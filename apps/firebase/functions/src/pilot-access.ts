import { Timestamp, type Firestore, type Transaction } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';

export function hasPilotAccess(grant: FirebaseFirestore.DocumentData | undefined, now = Timestamp.now()): boolean {
  return grant?.active === true && grant.expiresAt instanceof Timestamp &&
    grant.expiresAt.valueOf() > now.valueOf();
}

export async function requirePilotAccess(tx: Transaction, db: Firestore, uid: string): Promise<void> {
  const grant = await tx.get(db.doc(`pilotAccess/${uid}`));
  if (!hasPilotAccess(grant.data())) {
    throw new HttpsError('permission-denied', 'Active pilot access is required.');
  }
}
