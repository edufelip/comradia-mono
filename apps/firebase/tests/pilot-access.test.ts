import { after, before, beforeEach, it } from 'node:test';
import { assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDocFromServer, getDocs, setDoc } from 'firebase/firestore';
import { db, match, message, profile, seedPilots, swipe, testEnvironment } from './helpers';

let env: RulesTestEnvironment;
before(async () => {
  env = await testEnvironment('pilot-access');
});
after(() => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await seedPilots(env, 'bob');
});

it('allows only a direct own grant lookup and rejects client-issued grants', async () => {
  const client = db(env.authenticatedContext('alice'));
  const own = doc(client, 'pilotAccess/alice');
  const other = doc(client, 'pilotAccess/bob');
  const data = { active: true, expiresAt: new Date(Date.now() + 3600_000) };
  await assertSucceeds(getDocFromServer(own));
  await assertFails(setDoc(own, data));
  await assertFails(getDocFromServer(doc(db(env.unauthenticatedContext()), 'pilotAccess/bob')));
  await seedPilots(env, 'alice');
  await assertSucceeds(getDocFromServer(own));
  await assertFails(getDocFromServer(other));
  await assertFails(getDocs(collection(client, 'pilotAccess')));
  for (const grant of [own, other]) {
    await assertFails(setDoc(grant, data));
    await assertFails(deleteDoc(grant));
  }
});

it('checks the current grant on reads and writes even with spoofed token claims', async () => {
  const client = db(env.authenticatedContext('alice', { active: true, pilotAccess: true }));
  const card = doc(client, 'profiles/bob');
  const action = doc(client, 'users/alice/swipes/bob');
  const token = doc(client, 'users/alice/pushTokens/' + 'a'.repeat(64));
  const otherToken = doc(client, 'users/bob/pushTokens/' + 'b'.repeat(64));
  async function denied() {
    await assertSucceeds(getDocFromServer(doc(client, 'pilotAccess/alice')));
    await assertFails(getDocFromServer(card));
    await assertFails(setDoc(action, swipe()));
    await assertFails(getDocFromServer(token));
    await assertFails(deleteDoc(otherToken));
  }
  await env.withSecurityRulesDisabled(async (context) => {
    const store = db(context);
    await setDoc(doc(store, card.path), profile());
    await setDoc(doc(store, token.path), { token: 'fixture' });
    await denied();
    const grant = doc(store, 'pilotAccess/alice');
    const future = new Date(Date.now() + 3600_000);
    await setDoc(grant, { active: true, expiresAt: future });
    await assertSucceeds(getDocFromServer(card));
    await assertSucceeds(setDoc(action, swipe()));
    await setDoc(grant, { active: false, expiresAt: future });
    await denied();
    await assertFails(deleteDoc(action));
    await assertSucceeds(deleteDoc(token));
    for (const data of [
      { active: true, expiresAt: new Date(0) },
      { active: true, expiresAt: future.toISOString() },
      { active: 'true', expiresAt: future },
      { active: true },
      { expiresAt: future },
    ]) {
      await setDoc(grant, data);
      await denied();
    }
    await setDoc(grant, { active: true, expiresAt: future });
    await assertSucceeds(getDocFromServer(card));
    await assertSucceeds(deleteDoc(action));
  });
});

it('revokes chat reads and sends on the same client without erasing the other member’s history', async () => {
  const alice = db(env.authenticatedContext('alice'));
  const bob = db(env.authenticatedContext('bob'));
  const thread = 'matches/alice_bob';
  const sent = thread + '/messages/first';
  const next = thread + '/messages/second';
  await seedPilots(env, 'alice');
  await env.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(db(context), thread), match('alice', 'bob'));
  });
  await assertSucceeds(setDoc(doc(alice, sent), message()));
  await assertSucceeds(getDocFromServer(doc(alice, sent)));
  await env.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(db(context), 'pilotAccess/alice'), {
      active: false,
      expiresAt: new Date(Date.now() + 60_000),
    });
  });
  await assertFails(getDocFromServer(doc(alice, thread)));
  await assertFails(getDocFromServer(doc(alice, sent)));
  await assertFails(getDocs(collection(alice, thread + '/messages')));
  await assertFails(setDoc(doc(alice, next), message()));
  await assertFails(deleteDoc(doc(alice, sent)));
  await assertSucceeds(getDocFromServer(doc(bob, sent)));
  await seedPilots(env, 'alice');
  await assertSucceeds(getDocFromServer(doc(alice, sent)));
  await assertSucceeds(setDoc(doc(alice, next), message()));
});
