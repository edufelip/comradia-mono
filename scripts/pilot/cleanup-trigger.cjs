// Only the Auth emulator initiates cleanup. No application handlers are imported here.
const assert = require('node:assert/strict');
const { setTimeout: delay } = require('node:timers/promises');
const { initializeApp, deleteApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');
const { getStorage } = require('firebase-admin/storage');

async function main() {
  const { SMOKE_PROJECT: projectId, SMOKE_BASE } = process.env;
  assert.match(SMOKE_BASE, /^28\d\d0$/);
  assert.equal(projectId, 'demo-cleanup-' + SMOKE_BASE);
  const host = (offset) => '127.0.0.1:' + (Number(SMOKE_BASE) + offset);
  assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, host(0));
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST, host(1));
  assert.equal(process.env.FIREBASE_STORAGE_EMULATOR_HOST, host(2));
  assert.equal(process.env.STORAGE_EMULATOR_HOST, 'http://' + host(2));
  const app = initializeApp({
    projectId,
    storageBucket: projectId + '.appspot.com',
  });
  try {
    const auth = getAuth(app);
    const db = getFirestore(app);
    const bucket = getStorage(app).bucket();
    const uid = 'synthetic';
    const peer = 'synthetic2';
    await auth.createUser({ uid });
    const docs = [
      'users/' + uid,
      'profiles/' + uid,
      'pilotAccess/' + uid,
      'users/' + uid + '/blocks/' + peer,
      'likes/' + uid + '/from/' + peer,
    ].map((path) => db.doc(path));
    const retained = db.doc('profiles/' + peer);
    const photos = [uid, peer].map((id) => bucket.file('photos/' + id + '/avatar.jpg'));
    const jpeg = Buffer.from([255, 216, 255, 217]);
    await Promise.all([...docs, retained].map((ref) => ref.set({ active: false })));
    for (const file of photos)
      await file.save(jpeg, { contentType: 'image/jpeg', resumable: false });
    assert.ok((await db.getAll(...docs)).every((doc) => doc.exists));
    assert.ok((await photos[0].exists())[0]);
    await auth.deleteUser(uid);
    await assert.rejects(auth.getUser(uid), { code: 'auth/user-not-found' });
    const deadline = Date.now() + 30000;
    for (;;) {
      const remaining = (await db.getAll(...docs))
        .filter((doc) => doc.exists)
        .map((doc) => doc.ref.path);
      if ((await photos[0].exists())[0]) remaining.push(photos[0].name);
      if (!remaining.length) break;
      if (Date.now() >= deadline) assert.fail('Still present: ' + remaining.join(', '));
      await delay(400);
    }
    assert.deepEqual((await retained.get()).data(), { active: false });
    assert.deepEqual((await photos[1].download())[0], jpeg);
    console.log(
      'PASS: Auth deletion removed five documents and photo, retained peer profile and photo.',
    );
  } finally {
    await deleteApp(app);
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
