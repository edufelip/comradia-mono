import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { it } from 'node:test';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { cleanupDeletedAccount, FirebaseAccountCleanupStore } from '../src/account-cleanup.js';
import { cleanupDeletedMatch } from '../src/match-cleanup.js';
import { hasPilotAccess } from '../src/pilot-access.js';

it('cleans a revoked account on retry while retaining safety records and peer data', async (t) => {
  for (const key of ['FIRESTORE_EMULATOR_HOST', 'FIREBASE_STORAGE_EMULATOR_HOST']) {
    assert.match(process.env[key] ?? '', /^127\.0\.0\.1:\d+$/, key);
  }
  if (process.env.STORAGE_EMULATOR_HOST) {
    assert.equal(process.env.STORAGE_EMULATOR_HOST, 'http://' + process.env.FIREBASE_STORAGE_EMULATOR_HOST);
  }
  const projectId = 'demo-comradia-cleanup';
  const app = initializeApp({ projectId, storageBucket: projectId + '.appspot.com' }, randomUUID());
  t.after(() => deleteApp(app));
  const db = getFirestore(app);
  const bucket = getStorage(app).bucket();
  const store = new FirebaseAccountCleanupStore(db, bucket);
  const uid = randomUUID();
  const peer = uid + '2';
  const users = [uid, peer];
  const matchId = users.join('_');
  const match = db.doc('matches/' + matchId);
  const grant = db.doc('pilotAccess/' + uid);
  const active = { active: true, expiresAt: Timestamp.fromMillis(Date.now() + 60000) };
  const photo = bucket.file('photos/' + uid + '/avatar.jpg');
  const peerPhoto = bucket.file('photos/' + peer + '/avatar.jpg');
  const removed = [
    'profiles/' + uid, grant.path, 'users/' + uid, 'users/' + uid + '/pushTokens/device',
    'users/' + uid + '/swipes/' + peer, 'users/' + uid + '/blocks/' + peer,
    'likes/' + peer + '/from/' + uid, 'likes/' + uid + '/from/' + peer,
    'blocks/' + peer + '/by/' + uid, match.path, 'gamification/' + uid + '/ledger/entry',
  ];
  const retained = {
    ['users/' + peer]: { name: 'Peer' },
    ['profiles/' + peer]: { name: 'Peer' },
    ['pilotAccess/' + peer]: active,
    ['users/' + peer + '/pushTokens/device']: { token: 'peer' },
    ['users/' + peer + '/blocks/' + uid]: { blocked: true },
    ['blocks/' + uid + '/by/' + peer]: { blocked: true },
    ['reports/' + peer + '_' + uid]: {
      reporter: peer, target: uid, reason: 'spam', details: '', context: 'chat', createdAt: Timestamp.fromMillis(1000),
    },
  };
  const redemption = db.doc('redemptions/' + uid);
  const batch = db.batch();
  for (const path of removed) batch.set(db.doc(path), { fixture: true });
  for (const [path, data] of Object.entries(retained)) batch.set(db.doc(path), data);
  batch.set(grant, active);
  batch.set(db.doc('users/' + uid + '/swipes/' + peer), { direction: 'like' });
  batch.set(redemption, { uid, code: 'private', redeemEntryIds: ['entry'], status: 'used' });
  batch.set(match, { users });
  const messages = users.map((senderId) => match.collection('messages').doc(senderId));
  for (const message of messages) batch.set(message, { from: message.id, text: 'hello', createdAt: Timestamp.now() });
  await batch.commit();
  await Promise.all([photo.save('mine'), peerPhoto.save('theirs')]);
  assert.ok(hasPilotAccess((await grant.get()).data(), Timestamp.now()));
  await grant.update({ active: false });
  assert.equal(hasPilotAccess((await grant.get()).data(), Timestamp.now()), false);
  const before = await match.get();

  // Fail after Firestore commits, then retry with the unmodified adapter.
  const fault = t.mock.method(store, 'deletePhotos', async () => { throw new Error('interrupted'); });
  await assert.rejects(cleanupDeletedAccount(uid, store), /interrupted/);
  fault.mock.restore();
  assert.equal((await match.get()).exists, false);
  assert.equal((await photo.exists())[0], true);
  assert.equal((await match.collection('messages').get()).size, 2);

  for (const expected of [2, 0]) {
    await cleanupDeletedAccount(uid, store);
    assert.equal(await cleanupDeletedMatch(db, matchId, before.get('users')), expected);
    for (const doc of await db.getAll(...removed.map((path) => db.doc(path)), ...messages)) {
      assert.equal(doc.exists, false, doc.ref.path);
    }
    for (const [path, data] of Object.entries(retained)) {
      assert.deepEqual((await db.doc(path).get()).data(), data, path);
    }
    assert.deepEqual((await redemption.get()).data(), { status: 'used' });
    assert.equal((await photo.exists())[0], false);
    assert.equal((await peerPhoto.download())[0].toString(), 'theirs');
  }
});
