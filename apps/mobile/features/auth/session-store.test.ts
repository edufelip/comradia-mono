import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';

import { useOnboardingStore } from '@/features/onboarding/onboarding-store';
import type { PublicProfile } from '@/features/profile/profile-schema';
import type { AuthUser, Backend } from '@/services/backend/types';

import { INITIAL_SESSION, useSessionStore } from './session-store';
import { syncSession } from './session-sync';

const state = () => useSessionStore.getState();
const user: AuthUser = { uid: 'u1', phoneNumber: '+5511999990000', email: null, displayName: null };
const profile = { displayName: 'Ana' } as PublicProfile;

function fakeBackend(getProfile: (uid: string) => Promise<PublicProfile | null>) {
  let listener: ((u: AuthUser | null) => void) | null = null;
  const backend = {
    onAuthChanged(l: (u: AuthUser | null) => void) {
      listener = l;
      return () => {
        listener = null;
      };
    },
    onPilotAccess(_uid: string, next: (until: number) => void) {
      next(Date.now() + 3600000);
      return () => {};
    },
    getProfile,
  } as unknown as Backend;
  return { backend, emit: (u: AuthUser | null) => listener?.(u), active: () => listener !== null };
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

describe('session store', () => {
  beforeEach(() => useSessionStore.setState(INITIAL_SESSION));

  it('starts loading', () => {
    assert.equal(state().status, 'loading');
  });

  it('routes a user without a profile to onboarding, and with one to ready', () => {
    state().setSignedIn(user, null);
    assert.equal(state().status, 'needsOnboarding');
    state().setSignedIn(user, profile);
    assert.equal(state().status, 'ready');
    assert.equal(state().profile, profile);
  });

  it('completes onboarding only while signed in', () => {
    state().completeOnboarding(profile);
    assert.equal(state().status, 'loading');
    state().setSignedIn(user, null);
    state().completeOnboarding(profile);
    assert.equal(state().status, 'ready');
  });

  it('clears everything on sign-out', () => {
    state().setSignedIn(user, profile);
    state().setSignedOut();
    assert.deepEqual(
      { status: state().status, user: state().user, profile: state().profile },
      { status: 'signedOut', user: null, profile: null },
    );
  });
});

describe('syncSession', () => {
  beforeEach(() => useSessionStore.setState(INITIAL_SESSION));

  it('follows auth events and loads the profile', async () => {
    const fake = fakeBackend(async () => profile);
    const stop = syncSession(fake.backend);
    fake.emit(null);
    assert.equal(state().status, 'signedOut');
    fake.emit(user);
    await tick();
    assert.equal(state().status, 'ready');
    stop();
    assert.equal(fake.active(), false);
  });

  it('marks an error when the profile read fails', async () => {
    const fake = fakeBackend(async () => {
      throw new Error('offline');
    });
    const stop = syncSession(fake.backend);
    fake.emit(user);
    await tick();
    stop();
    assert.equal(state().status, 'error');
    assert.equal(state().user, user);
  });

  it('ignores a slow profile read that finishes after sign-out', async () => {
    let resolve: (p: PublicProfile) => void = () => undefined;
    const fake = fakeBackend(() => new Promise((r) => (resolve = r)));
    syncSession(fake.backend);
    fake.emit(user);
    fake.emit(null);
    resolve(profile);
    await tick();
    assert.equal(state().status, 'signedOut');
  });
});

describe('pilot authorization', () => {
  beforeEach(() => useSessionStore.setState(INITIAL_SESSION));

  function start(read: Backend['getProfile']) {
    const fake = fakeBackend(read);
    const grants: ((expiration: number | null) => void)[] = [];
    const failures: (() => void)[] = [];
    let stops = 0;
    fake.backend.onPilotAccess = (_uid, next, error) => {
      grants.push(next);
      failures.push(error);
      return () => {
        stops++;
      };
    };
    const stop = syncSession(fake.backend);
    fake.emit(user);
    return { stop, emit: fake.emit, grants, failures, stops: () => stops };
  }

  it('never reads a profile before server approval and clears it on revocation', async (t) => {
    let reads = 0;
    const app = start(async () => {
      reads++;
      return profile;
    });
    t.after(app.stop);
    assert.equal(state().status, 'loading');
    app.grants[0](null);
    app.grants[0](Date.now() - 1);
    assert.equal(reads, 0);
    assert.equal(state().status, 'restricted');
    app.grants[0](Date.now() + 3600000);
    await tick();
    assert.equal(state().status, 'ready');
    app.grants[0](null);
    state().completeOnboarding(profile);
    assert.equal(state().profile, null);
    assert.equal(state().status, 'restricted');
  });

  it('ignores a delayed profile after revocation and a stale grant after switching users', async () => {
    let resolve!: (p: PublicProfile) => void;
    const app = start(
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    );
    app.grants[0](Date.now() + 60000);
    app.grants[0](null);
    resolve(profile);
    await tick();
    assert.equal(state().status, 'restricted');
    app.emit({ ...user, uid: 'other' });
    assert.equal(app.stops(), 1);
    app.grants[1](null);
    app.grants[0](Date.now() + 60000);
    app.failures[0]();
    await tick();
    assert.equal(state().user?.uid, 'other');
    assert.equal(state().status, 'restricted');
    app.stop();
    assert.equal(app.stops(), 2);
    app.grants[1](Date.now() + 60000);
    assert.equal(state().status, 'restricted');
  });

  it('drops protected state on connection loss, rechecks after recovery and respects renewed expiry', async (t) => {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000 });
    const app = start(async () => profile);
    t.after(app.stop);
    app.grants[0](2000);
    await tick();
    app.failures[0]();
    assert.equal(state().status, 'error');
    assert.equal(state().profile, null);
    app.grants[0](2000);
    await tick();
    app.grants[0](3000);
    t.mock.timers.tick(1000);
    assert.equal(state().status, 'ready');
    t.mock.timers.tick(1000);
    assert.equal(state().status, 'restricted');
  });

  it('clears a private draft when an account changes during an access retry', async (t) => {
    const app = start(async () => null);
    t.after(app.stop);
    t.after(() => useOnboardingStore.getState().reset());
    app.grants[0](Date.now() + 60000);
    await tick();
    useOnboardingStore.getState().setDisplayName('Private name');
    app.failures[0]();
    app.emit(user);
    assert.equal(state().status, 'loading');
    app.emit({ ...user, uid: 'other' });
    app.grants[2](Date.now() + 60000);
    await tick();
    assert.equal(state().status, 'needsOnboarding');
    assert.equal(useOnboardingStore.getState().displayName, '');
  });

  it('cannot reenter through a timed out profile read', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    let resolve!: (p: PublicProfile) => void;
    const app = start(
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    );
    t.after(app.stop);
    app.grants[0](Date.now() + 60000);
    t.mock.timers.tick(15000);
    assert.equal(state().status, 'error');
    resolve(profile);
    await tick();
    assert.equal(state().status, 'error');
    assert.equal(state().profile, null);
  });

  it('offers retry when the server does not confirm access', (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const app = start(async () => profile);
    t.after(app.stop);
    t.mock.timers.tick(15000);
    assert.equal(state().status, 'error');
    assert.equal(state().profile, null);
  });
});
