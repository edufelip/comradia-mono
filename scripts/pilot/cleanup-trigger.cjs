// Only the Auth emulator initiates cleanup. No application handlers are imported here.
const assert = require('node:assert/strict');
const { setTimeout: delay } = require('node:timers/promises');
const { initializeApp, deleteApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');
const { getStorage } = require('firebase-admin/storage');

// Run the real website client through the Functions HTTP adapter, with only
// the transport redirected to loopback. The shipped website stays closed.
async function exerciseIntake(db, projectId, host) {
  const { pilot, requestInvite } = await import('./pilot.mjs');
  assert.equal(pilot.verified, false);
  const origin = 'https://pilot.example';
  const config = {
    verified: true, endpoint: '/requests', policyUrl: '/privacy',
    noticeVersion: 'emulator-1', retentionDays: 7, withdrawalEmail: 'support@pilot.example',
  };
  const fields = { city: 'São Paulo', email: 'sample@pilot.example', adult: true, consent: true };
  const send = async (path, init) => {
    assert.equal(path, config.endpoint);
    const url = 'http://' + host + '/' + projectId + '/southamerica-east1/requestPilotInvite';
    const response = await fetch(url, { ...init, headers: { ...init.headers, Origin: origin } });
    if (response.ok) {
      assert.equal(response.status, 202);
      assert.match(response.headers.get('cache-control') ?? '', /no-store/);
      assert.deepEqual(await response.clone().json(), { accepted: true });
    }
    return response;
  };
  const requests = db.collection('pilotRequests');
  await assert.rejects(
    requestInvite({ ...config, noticeVersion: 'stale' }, origin, fields, send),
    /Notice changed/,
  );
  assert.equal((await requests.get()).size, 0);
  await requestInvite(config, origin, fields, send);
  const saved = await requests.get();
  assert.equal(saved.size, 1);
  const row = saved.docs[0];
  const { consentedAt, expireAt, ...values } = row.data();
  assert.deepEqual(values, { ...fields, noticeVersion: config.noticeVersion });
  assert.equal(expireAt.toMillis() - consentedAt.toMillis(), 7 * 86400000);
  await requestInvite(config, origin, { ...fields, email: fields.email.toUpperCase() }, send);
  assert.equal((await requests.get()).size, 1);
  assert.deepEqual((await row.ref.get()).data(), row.data());
  for (const name of ['pilotAccess', 'users', 'profiles']) {
    assert.equal((await db.collection(name).get()).size, 0);
  }
  // Simulate the operator removing this fixture after a verified withdrawal.
  await row.ref.delete({ lastUpdateTime: row.updateTime });
  assert.equal((await requests.get()).size, 0);
  console.log('PASS: stale notice rejected, duplicate preserved consent and expiry, no membership created, synthetic request removed.');
}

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
    await exerciseIntake(db, projectId, host(3));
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
