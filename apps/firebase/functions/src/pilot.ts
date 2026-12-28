import { createHash } from 'node:crypto';
import { Timestamp, type Firestore } from 'firebase-admin/firestore';
import type { Request, Response } from 'express';

const cityName = /^[\p{L}\p{M}]+(?:[ ’'.-]+[\p{L}\p{M}]+)*$/u;
const address = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function parseInvite(body: unknown) {
  if (!body || typeof body !== 'object' || Object.keys(body).length !== 4) return null;
  const { city, email, adult, consent } = body as Record<string, unknown>;
  if (adult !== true || consent !== true || typeof city !== 'string' || typeof email !== 'string') {
    return null;
  }
  const municipality = city.trim().normalize('NFC');
  const contact = email.trim().toLowerCase();
  if (municipality.length > 100 || !cityName.test(municipality) ||
      contact.length > 254 || !address.test(contact)) return null;
  return { city: municipality, email: contact, adult, consent };
}

/** Write-only intake. No registration, profile, notification or invitation is created. */
export function pilotHandler(db: Firestore, config: NodeJS.ProcessEnv) {
  return async (req: Request, res: Response) => {
    res.set('Cache-Control', 'no-store');
    const { PILOT_OPEN, PILOT_ORIGIN, PILOT_RETENTION_DAYS, PILOT_NOTICE_VERSION } = config;
    const days = Number(PILOT_RETENTION_DAYS);
    if (PILOT_OPEN !== 'true' || !PILOT_ORIGIN || !/^https:\/\/[a-z\d.-]+$/i.test(PILOT_ORIGIN) ||
        !PILOT_NOTICE_VERSION?.trim() || !Number.isInteger(days) || days < 1 || days > 30) {
      res.sendStatus(404);
      return;
    }
    if (req.method !== 'POST') {
      res.set('Allow', 'POST').sendStatus(405);
      return;
    }
    if (req.get('origin') !== PILOT_ORIGIN) {
      res.sendStatus(403);
      return;
    }
    const invite = req.is('application/json') && parseInvite(req.body);
    if (!invite) {
      res.sendStatus(400);
      return;
    }

    // create() is atomic. A duplicate must never replace another person's city or renew consent.
    const id = createHash('sha256').update(invite.email).digest('hex');
    const consentedAt = Timestamp.now();
    try {
      await db.collection('pilotRequests').doc(id).create({
        ...invite,
        noticeVersion: PILOT_NOTICE_VERSION,
        consentedAt,
        expireAt: Timestamp.fromMillis(consentedAt.toMillis() + days * 86400000),
      });
    } catch (error) {
      // gRPC ALREADY_EXISTS gets the same acknowledgment. Do not log contact details.
      if ((error as { code?: number })?.code !== 6) {
        res.sendStatus(503);
        return;
      }
    }
    res.status(202).json({ accepted: true });
  };
}
