import assert from 'node:assert/strict';
import { it } from 'node:test';
import { watchInvitation } from './watch-invitation';

function fixture() {
  const grants: (number | null)[] = [];
  let next!: (expiry: number | null) => void;
  let fail!: () => void;
  let resolve!: (expiry: number | null) => void;
  let reject!: (error: Error) => void;
  let reads = 0;
  let errors = 0;
  let stopped = false;
  const stop = watchInvitation(
    (receive, error) => {
      next = receive;
      fail = error;
      return () => {
        stopped = true;
      };
    },
    () => {
      reads++;
      return new Promise<number | null>((accept, decline) => {
        resolve = accept;
        reject = decline;
      });
    },
    (value) => grants.push(value),
    () => {
      errors++;
    },
  );
  return {
    next,
    fail,
    grants,
    stop,
    reads: () => reads,
    stopped: () => stopped,
    errors: () => errors,
    finish: async (value: number | null | Error) => {
      if (value instanceof Error) reject(value);
      else resolve(value);
      await Promise.resolve();
    },
  };
}

void it('recovers a missed grant once, keeps the live watch and honors revocation', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const f = fixture();
  f.next(null);
  t.mock.timers.tick(2500);
  assert.equal(f.reads(), 1);
  assert.deepEqual(f.grants, [null]);
  await f.finish(500);
  assert.equal(f.stopped(), false);
  f.next(null);
  t.mock.timers.tick(10000);
  assert.deepEqual(f.grants, [null, 500, null]);
  assert.equal(f.reads(), 1);
  f.stop();
  assert.equal(f.stopped(), true);
});

void it('ignores stale server results after logout, error, revocation or a newer grant', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const reason of ['logout', 'error', 'revoke', 'grant']) {
    const f = fixture();
    f.next(null);
    t.mock.timers.tick(2500);
    if (reason === 'logout') f.stop();
    if (reason === 'error') f.fail();
    if (reason === 'revoke') f.next(null);
    if (reason === 'grant') f.next(700);
    await f.finish(500);
    assert.equal(f.grants.includes(500), false);
    assert.equal(f.errors(), reason === 'error' ? 1 : 0);
    if (reason !== 'logout') f.stop();
  }
});

void it('never admits on an empty or failed read and still accepts live updates', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const result of [null, new Error('offline')]) {
    const f = fixture();
    f.next(null);
    t.mock.timers.tick(2500);
    await f.finish(result);
    assert.deepEqual(f.grants, [null]);
    f.next(700);
    assert.deepEqual(f.grants, [null, 700]);
    f.stop();
  }
});

void it('cancels pending reads on acceptance, logout or error and never retries revocation', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const reason of ['accept', 'logout', 'error', 'revoke']) {
    const f = fixture();
    f.next(reason === 'revoke' ? 500 : null);
    if (reason === 'accept') f.next(500);
    if (reason === 'logout') f.stop();
    if (reason === 'error') f.fail();
    if (reason === 'revoke') f.next(null);
    t.mock.timers.tick(5000);
    assert.equal(f.reads(), 0);
    if (reason !== 'logout') f.stop();
  }
});
