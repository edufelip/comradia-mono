import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { initializeTestEnvironment, assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { listAll } from 'firebase/storage';
import { EMULATOR_ORIGIN, seedPilots, testEnvironment } from './helpers';

let grants: RulesTestEnvironment;
let env: RulesTestEnvironment;
let alice: ReturnType<RulesTestEnvironment['authenticatedContext']>;
let bob: ReturnType<RulesTestEnvironment['authenticatedContext']>;
let signedOut: ReturnType<RulesTestEnvironment['unauthenticatedContext']>;

const JPEG = new Uint8Array(1024);
const JPEG_TYPE = { contentType: 'image/jpeg' };

before(async () => {
  env = await testEnvironment('storage', { storage: true });
  // Storage resolves firestore.get against the CLI project, regardless of the test bucket.
  const origin = new URL(EMULATOR_ORIGIN);
  grants = await initializeTestEnvironment({
    projectId: 'demo-comradia',
    firestore: { host: origin.hostname, port: Number(origin.port) },
  });
  alice = env.authenticatedContext('storage-alice');
  bob = env.authenticatedContext('storage-bob');
  signedOut = env.unauthenticatedContext();
});

after(async () => {
  await grants.withSecurityRulesDisabled(async (context) => {
    const store = context.firestore();
    for (const uid of ['storage-alice', 'storage-bob', 'storage-guest']) {
      await store.doc(`pilotAccess/${uid}`).delete();
    }
  });
  await grants.cleanup();
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearStorage();
  await seedPilots(grants, 'storage-alice', 'storage-bob');
});

/**
 * Wraps the upload in a native promise: `assertFails` on the raw upload task did not see
 * the permission error reliably.
 */
type Context = ReturnType<RulesTestEnvironment['authenticatedContext']>;

async function upload(
  context: Context,
  path: string,
  bytes: Uint8Array,
  meta: { contentType: string },
) {
  await context.storage().ref(path).put(bytes, meta);
}

/** Writes a file with the rules bypassed, to set up read, overwrite and delete tests. */
function seed(path: string) {
  return env.withSecurityRulesDisabled(async (context) => {
    await context.storage().ref(path).put(JPEG, JPEG_TYPE);
  });
}

describe('portrait upload', () => {
  it('allows the owner to upload a small JPEG to their own folder', async () => {
    await assertSucceeds(upload(alice, 'photos/storage-alice/abc123.jpg', JPEG, JPEG_TYPE));
  });

  it('denies another user uploading into alice’s folder', async () => {
    await assertFails(upload(bob, 'photos/storage-alice/abc123.jpg', JPEG, JPEG_TYPE));
  });

  it('denies a signed-out upload', async () => {
    await assertFails(upload(signedOut, 'photos/storage-alice/abc123.jpg', JPEG, JPEG_TYPE));
  });

  it('denies a content type other than image/jpeg', async () => {
    await assertFails(upload(alice, 'photos/storage-alice/abc123.jpg', JPEG, { contentType: 'image/png' }));
  });

  it('denies a file over 5 MB', async () => {
    const tooBig = new Uint8Array(5 * 1024 * 1024 + 1);
    await assertFails(upload(alice, 'photos/storage-alice/abc123.jpg', tooBig, JPEG_TYPE));
  });

  it('denies a file name that is not a .jpg id', async () => {
    await assertFails(upload(alice, 'photos/storage-alice/abc.png', JPEG, JPEG_TYPE));
  });

  it('denies a path outside photos/{uid}/', async () => {
    await assertFails(upload(alice, 'other/alice.jpg', JPEG, JPEG_TYPE));
  });

  it('denies overwriting an existing portrait', async () => {
    await seed('photos/storage-alice/abc123.jpg');
    await assertFails(upload(alice, 'photos/storage-alice/abc123.jpg', JPEG, JPEG_TYPE));
  });
});

describe('portrait read', () => {
  it('allows another signed-in user to read a portrait', async () => {
    await seed('photos/storage-alice/abc123.jpg');
    await assertSucceeds(bob.storage().ref('photos/storage-alice/abc123.jpg').getMetadata());
  });

  it('allows only the folder owner to list their portraits', async () => {
    await seed('photos/storage-alice/abc123.jpg');
    await assertSucceeds(listAll(alice.storage().ref('photos/storage-alice')));
    await assertFails(listAll(bob.storage().ref('photos/storage-alice')));
  });

  it('denies a signed-out read', async () => {
    await seed('photos/storage-alice/abc123.jpg');
    await assertFails(signedOut.storage().ref('photos/storage-alice/abc123.jpg').getMetadata());
  });
});

describe('portrait delete', () => {
  it('allows the owner to delete their portrait', async () => {
    await seed('photos/storage-alice/abc123.jpg');
    await assertSucceeds(alice.storage().ref('photos/storage-alice/abc123.jpg').delete());
  });

  it('denies another user deleting it', async () => {
    await seed('photos/storage-alice/abc123.jpg');
    await assertFails(bob.storage().ref('photos/storage-alice/abc123.jpg').delete());
  });
});

it('rechecks portrait access for the same session when the grant changes', async () => {
  const guest = env.authenticatedContext('storage-guest', { active: true });
  const path = 'photos/storage-guest/avatar.jpg';
  await seed(path);
  const portrait = guest.storage().ref(path);
  async function denied() {
    await assertFails(portrait.getMetadata());
    await assertFails(listAll(guest.storage().ref('photos/storage-guest')));
    await assertFails(upload(guest, 'photos/storage-guest/new.jpg', JPEG, JPEG_TYPE));
    await assertFails(portrait.delete());
  }
  await grants.withSecurityRulesDisabled(async (context) => {
    const grant = context.firestore().doc('pilotAccess/storage-guest');
    await grant.delete();
    await denied();
    const future = new Date(Date.now() + 3600_000);
    await grant.set({ active: true, expiresAt: future });
    await assertSucceeds(portrait.getMetadata());
    for (const data of [
      { active: false, expiresAt: future },
      { active: true, expiresAt: new Date(0) },
      { active: true, expiresAt: future.toISOString() },
      { active: 'true', expiresAt: future },
    ]) {
      await grant.set(data);
      await denied();
    }
  });
});

// Regression evidence for pre-pilot portraits. The legacy URL is a separate
// capability. Treat outstanding links as a rollout gate even if a grant is gone.
it('distinguishes legacy download links from new authenticated reads after revocation', async () => {
  const path = 'photos/storage-alice/legacy.jpg';
  await upload(alice, path, JPEG, JPEG_TYPE);
  const viewer = bob.storage().ref(path);
  const legacy = new URL(await viewer.getDownloadURL());
  assert.equal(legacy.hostname, '127.0.0.1');
  const read = async () => {
    const response = await fetch(legacy, { redirect: 'error', signal: AbortSignal.timeout(5000) });
    await response.arrayBuffer();
    return response.status;
  };
  assert.equal(await read(), 200);
  await grants.withSecurityRulesDisabled(async (context) => {
    await context.firestore().doc('pilotAccess/storage-bob').update({ active: false });
  });
  await assertFails(viewer.getMetadata());
  assert.equal(await read(), 200);
  await assertSucceeds(alice.storage().ref(path).delete());
  // Without a valid token the emulator denies anonymous reads before reporting existence.
  assert.equal(await read(), 403);
});
