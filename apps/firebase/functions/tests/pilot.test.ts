import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { after, before, it } from 'node:test';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import express from 'express';
import { pilotHandler } from '../src/pilot.js';

if (process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:8089') {
  throw new Error('Pilot tests require the local Firestore emulator');
}

const app = initializeApp({ projectId: 'demo-comradia-pilot' }, randomUUID());
const db = getFirestore(app);
const origin = 'https://pilot.example';
const config = {
  PILOT_OPEN: 'true', PILOT_ORIGIN: origin, PILOT_RETENTION_DAYS: '30', PILOT_NOTICE_VERSION: 'test-1',
};
const request = { city: 'São Paulo', email: randomUUID() + '@example.org', adult: true, consent: true };
const server = express()
  .use(express.json())
  .all('/closed', pilotHandler(db, {}))
  .all('/incomplete', pilotHandler(db, { ...config, PILOT_NOTICE_VERSION: '' }))
  .all('/requests', pilotHandler(db, config))
  .listen(0, '127.0.0.1');

before(async () => {
  if (!server.listening) await once(server, 'listening');
});

after(async () => {
  server.close();
  await deleteApp(app);
});

async function send(body: unknown, path = '/requests', from = origin, method = 'POST', notice = 'test-1', days = '30') {
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  return fetch('http://127.0.0.1:' + address.port + path, {
    method, headers: { Origin: from, 'Content-Type': 'application/json',
      'X-Pilot-Notice': notice, 'X-Pilot-Days': days },
    body: method === 'POST' ? JSON.stringify(body) : undefined,
  });
}

it('fails closed without explicit configuration and rejects reads and other origins', async () => {
  assert.equal((await send(request, '/closed')).status, 404);
  assert.equal((await send(request, '/incomplete')).status, 404);
  assert.equal((await send(request, '/requests', 'https://other.example')).status, 403);
  assert.equal((await send(null, '/requests', origin, 'GET')).status, 405);
});

it('rejects stale consent or changed retention before storing anything', async () => {
  assert.equal((await send(request, '/requests', origin, 'POST', 'old')).status, 409);
  assert.equal((await send(request, '/requests', origin, 'POST', 'test-1', '7')).status, 409);
});

it('requires exactly four fields and explicit age and invitation consent', async () => {
  for (const change of [
    { adult: false }, { consent: 'yes' }, { email: 'invalid' }, { email: 'a b@example.org' },
    { city: 'Rua 123' }, { city: ' ' }, { city: 'a'.repeat(101) }, { politics: 'extra' },
  ]) assert.equal((await send({ ...request, ...change })).status, 400);
  assert.equal((await db.collection('pilotRequests').where('email', '==', request.email).get()).size, 0);
});

it('persists consent once, handles concurrent retries and permits operator withdrawal', async () => {
  const responses = await Promise.all([send(request), send(request)]);
  for (const response of responses) {
    assert.equal(response.status, 202);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await response.json(), { accepted: true });
  }
  const results = await db.collection('pilotRequests').where('email', '==', request.email).get();
  assert.equal(results.size, 1);
  const row = results.docs[0];
  assert.ok(!row.id.includes('@'));
  const { consentedAt, expireAt, ...fields } = row.data();
  assert.deepEqual(fields, { ...request, noticeVersion: 'test-1' });
  assert.equal(expireAt.toMillis() - consentedAt.toMillis(), 30 * 86400000);
  const retry = await send({ ...request, email: request.email.toUpperCase(), city: 'Recife' });
  assert.deepEqual(await retry.json(), { accepted: true });
  assert.deepEqual((await row.ref.get()).data(), row.data());
  // A previous request can remain physically present while Firestore TTL is pending.
  await row.ref.update({ expireAt: Timestamp.fromMillis(1), noticeVersion: 'old' });
  const fresh = { ...request, city: 'Recife' };
  assert.equal((await send(fresh)).status, 202);
  const replacement = await row.ref.get();
  assert.equal(replacement.get('city'), 'Recife');
  assert.equal(replacement.get('noticeVersion'), 'test-1');
  assert.ok(replacement.get('expireAt').toMillis() > Date.now());
  await row.ref.delete();
  assert.equal((await row.ref.get()).exists, false);
});

it('accepts the website client payload through a local HTTP route', async () => {
  const { requestInvite } = await import('../../../website/pilot.mjs');
  const site = {
    verified: true, noticeVersion: 'test-1', endpoint: '/requests', policyUrl: '/privacy',
    retentionDays: 30, withdrawalEmail: 'support@pilot.example',
  };
  const entry = { ...request, email: randomUUID() + '@example.org' };
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  await requestInvite(site, origin, entry, (path: string, init: RequestInit) =>
    fetch('http://127.0.0.1:' + address.port + path, {
      ...init, headers: { ...init.headers, Origin: origin },
    }));
  const saved = await db.collection('pilotRequests').where('email', '==', entry.email).get();
  assert.equal(saved.size, 1);
  assert.equal(saved.docs[0].get('city'), entry.city);
  await saved.docs[0].ref.delete();
});
