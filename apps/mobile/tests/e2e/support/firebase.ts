import { expect, type Page } from '@playwright/test';

// Must match apps/firebase/firebase.json and services/backend/config.ts.
const PROJECT = 'demo-comradia';
const AUTH = 'http://127.0.0.1:9099';
const FIRESTORE = 'http://127.0.0.1:8089';

export async function clearEmulators(): Promise<void> {
  await fetch(`${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
  await fetch(`${FIRESTORE}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, {
    method: 'DELETE',
  });
}

export async function seedProfiles(): Promise<void> {
  const { seed } = await import('../../../../firebase/scripts/seed.mjs');
  await seed();
}

/** Seeded Discover cards (apps/firebase/scripts/seed.mjs). Order is not guaranteed; match by id. */
export const SEEDED = [
  { id: 'seed-maya', name: 'Maya', age: 28 },
  { id: 'seed-lucas', name: 'Lucas', age: 31 },
  { id: 'seed-val', name: 'Val', age: 26 },
] as const;

/**
 * A Brazilian mobile number nobody else in this run uses, so parallel tests never share
 * an account. Returns the 11 national digits (area code + number).
 */
export function uniquePhone(): string {
  const n = Math.floor(Math.random() * 1e8)
    .toString()
    .padStart(8, '0');
  return `119${n}`;
}

/** The last SMS code the auth emulator "sent" to this number (E.164, e.g. +5511987654321). */
export async function latestSmsCode(e164: string): Promise<string> {
  let code: string | undefined;
  await expect
    .poll(
      async () => {
        const res = await fetch(`${AUTH}/emulator/v1/projects/${PROJECT}/verificationCodes`);
        const body = (await res.json()) as {
          verificationCodes?: { phoneNumber: string; code: string }[];
        };
        code = body.verificationCodes?.filter((c) => c.phoneNumber === e164).at(-1)?.code;
        return code;
      },
      { message: `SMS code for ${e164}` },
    )
    .toBeTruthy();
  return code as string;
}

// Form submission can finish before the Auth emulator has created the account.
async function lookupUid(field: 'phoneNumber' | 'email', value: string): Promise<string> {
  let uid: string | undefined;
  await expect
    .poll(
      async () => {
        const res = await fetch(
          `${AUTH}/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:lookup`,
          {
            method: 'POST',
            headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
            body: JSON.stringify({ [field]: [value] }),
          },
        );
        if (!res.ok) throw new Error(`accounts:lookup → ${res.status} ${await res.text()}`);
        const body = (await res.json()) as {
          users?: { localId: string; phoneNumber?: string; email?: string }[];
        };
        uid = body.users?.find((account) => account[field] === value)?.localId;
        return uid;
      },
      { message: `Auth emulator account for ${value}`, timeout: 30_000 },
    )
    .toBeTruthy();
  return uid!;
}

export function uidForPhone(e164: string): Promise<string> {
  return lookupUid('phoneNumber', e164);
}

export async function grantGooglePilot(email: string): Promise<void> {
  await setPilotAccess(await lookupUid('email', email));
}

export async function setPilotAccess(
  uid: string,
  active = true,
  expiresAt = Date.now() + 3_600_000,
) {
  await writeDoc(`pilotAccess/${uid}`, {
    active: { booleanValue: active },
    expiresAt: { timestampValue: new Date(expiresAt).toISOString() },
  });
}

/** Firestore emulator REST write as `owner` (bypasses rules), the same way scripts/seed.mjs does. */
async function writeDoc(path: string, fields: Record<string, unknown>): Promise<void> {
  const res = await fetch(
    `${FIRESTORE}/v1/projects/${PROJECT}/databases/(default)/documents/${path}`,
    {
      method: 'PATCH',
      headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields }),
    },
  );
  if (!res.ok) throw new Error(`PATCH ${path} → ${res.status} ${await res.text()}`);
}

/** Seeds `fromUid`'s like on `toUid` plus the swipe, as if they liked them in Discover. */
export async function seedLike(fromUid: string, toUid: string): Promise<void> {
  const createdAt = { timestampValue: new Date().toISOString() };
  await writeDoc(`likes/${toUid}/from/${fromUid}`, { createdAt });
  await writeDoc(`users/${fromUid}/swipes/${toUid}`, {
    direction: { stringValue: 'like' },
    createdAt,
  });
}

/** Seeds one chat message in `matchId`, sent by `fromUid`, with a fresh id. */
export async function seedMessage(matchId: string, fromUid: string, text: string): Promise<void> {
  const id = `seed-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  await writeDoc(`matches/${matchId}/messages/${id}`, {
    from: { stringValue: fromUid },
    text: { stringValue: text },
    createdAt: { timestampValue: new Date().toISOString() },
  });
}

/** Submit the real SMS challenge without changing the account's pilot status. */
export async function submitPhone(page: Page, nationalDigits = uniquePhone()): Promise<string> {
  await page.goto('/');
  await page.getByTestId('welcome-cta-start').click();
  await page.getByTestId('register-phone-input').fill(nationalDigits);
  await page.getByTestId('register-send-code').click();
  const e164 = `+55${nationalDigits}`;
  // S1C submits by itself on the sixth digit.
  await expect(page.getByTestId('verify-code-input')).toBeVisible();
  await page.getByTestId('verify-code-input').fill(await latestSmsCode(e164));
  return e164;
}

export async function signUpWithPhone(page: Page, nationalDigits = uniquePhone()): Promise<string> {
  const e164 = await submitPhone(page, nationalDigits);
  // Auth account creation can precede the client's first grant snapshot. Exercise
  // admission only after the app observes the pending account. Returning members
  // may already have a grant and must not depend on a second operator write.
  const waiting = page.getByTestId('pilot-restricted');
  const admitted = page.getByTestId('onboarding-name').or(page.getByTestId('discover-screen'));
  await expect(waiting.or(admitted).first()).toBeVisible();
  if (await waiting.isVisible()) await setPilotAccess(await uidForPhone(e164));
  await expect(admitted.first()).toBeVisible();
  return e164;
}

export async function seedCravos(uid: string): Promise<void> {
  const now = { timestampValue: new Date().toISOString() };
  const integer = (value: number) => ({ integerValue: String(value) });
  await writeDoc(`gamification/${uid}`, {
    balance: integer(160),
    lifetimeNet: integer(310),
    levelHighWaterMark: integer(310),
    levelId: { stringValue: 'flor' },
    updatedAt: now,
    streak: {
      mapValue: {
        fields: {
          currentWeeks: integer(2),
          recordWeeks: integer(4),
          pauseBank: integer(1),
          qualifiedThisWeek: { booleanValue: true },
          pausedUntil: { nullValue: null },
        },
      },
    },
    quest: {
      mapValue: {
        fields: {
          questId: { nullValue: null },
          weekStart: { stringValue: '2026-11-23' },
          target: integer(0),
          progress: integer(0),
          completedAt: { nullValue: null },
        },
      },
    },
  });
  await writeDoc(`gamification/${uid}/achievements/faisca`, {
    tier: integer(0),
    unlockedAt: now,
    status: { stringValue: 'unlocked' },
    updatedAt: now,
  });
}
