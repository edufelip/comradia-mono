import assert from 'node:assert/strict';
import { it } from 'node:test';
import { watchInvitation } from './watch-invitation';

function fixture() {
  const watches: { next: (n: number | null) => void; fail: () => void }[] = [];
  const grants: (number | null)[] = [];
  let errors = 0;
  let stops = 0;
  const stop = watchInvitation(
    (next, fail) => {
      watches.push({ next, fail });
      return () => {
        stops++;
      };
    },
    (value) => grants.push(value),
    () => {
      errors++;
    },
  );
  return { stop, watches, grants, errors: () => errors, stops: () => stops };
}
void it('rechecks an initially missing invitation once and ignores all stale responses', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const f = fixture();
  f.watches[0].next(null);
  t.mock.timers.tick(2500);
  assert.equal(f.stops(), 1);
  assert.equal(f.watches.length, 2);
  f.watches[0].next(999);
  f.watches[0].fail();
  assert.equal(f.errors(), 0);
  assert.deepEqual(f.grants, [null]);
  f.watches[1].next(null);
  t.mock.timers.tick(10000);
  assert.equal(f.watches.length, 2);
  f.watches[1].next(500);
  assert.deepEqual(f.grants, [null, null, 500]);
  f.stop();
  assert.equal(f.stops(), 2);
});
void it('cancels rechecks on acceptance, sign-out or a backend error and never retries revocation', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const reason of ['accept', 'logout', 'error', 'revoke']) {
    const f = fixture();
    f.watches[0].next(reason === 'revoke' ? 500 : null);
    if (reason === 'accept') f.watches[0].next(500);
    if (reason === 'logout') f.stop();
    if (reason === 'error') f.watches[0].fail();
    if (reason === 'revoke') f.watches[0].next(null);
    t.mock.timers.tick(5000);
    assert.equal(f.watches.length, 1);
    assert.equal(f.errors(), reason === 'error' ? 1 : 0);
    if (reason !== 'logout') f.stop();
  }
});
