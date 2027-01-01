import assert from 'node:assert/strict';
import { it } from 'node:test';
import { watchBlockLists } from './blocked-stream';

function harness() {
  const received: string[][] = [];
  const listeners: Parameters<Parameters<typeof watchBlockLists>[0]>[] = [];
  let errors = 0;
  let closed = 0;
  const watch: Parameters<typeof watchBlockLists>[0] = (emit, fail) => {
    listeners.push([emit, fail]);
    return () => {
      closed++;
    };
  };
  const stop = watchBlockLists(
    watch,
    watch,
    (ids) => received.push(ids),
    () => {
      errors++;
    },
  );
  const push = (side: number, ids: string[], fromCache = false, hasPendingWrites = false) =>
    listeners[side][0]({
      docs: ids.map((id) => ({ id })),
      metadata: { fromCache, hasPendingWrites },
    });
  return {
    stop,
    push,
    received,
    fail: listeners[0][1],
    errors: () => errors,
    closed: () => closed,
  };
}

void it('combines live blocks only after both lists arrive and ignores cached and pending clears', () => {
  const h = harness();
  h.push(0, ['a']);
  h.push(1, [], true);
  assert.deepEqual(h.received, []);
  h.push(1, ['a', 'b']);
  h.push(1, [], false, true);
  assert.deepEqual(h.received, [['a', 'b']]);
  h.push(1, []);
  assert.deepEqual(h.received.at(-1), ['a']);
  h.stop();
  h.push(0, []);
  h.fail();
  assert.equal(h.received.length, 2);
  assert.equal(h.errors(), 0);
  assert.equal(h.closed(), 2);
});

void it('never reveals a stale card after one listener loses its connection or fails', () => {
  const h = harness();
  h.push(0, []);
  h.push(1, ['a']);
  h.push(1, [], true);
  h.push(0, []);
  h.fail();
  assert.equal(h.errors(), 1);
  assert.deepEqual(h.received, [['a']]);
  h.stop();
});

void it('fails closed when one direction stays cached, even if its server result arrives late', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const h = harness();
  h.push(0, []);
  h.push(1, [], true);
  t.mock.timers.tick(14999);
  assert.equal(h.errors(), 0);
  t.mock.timers.tick(1);
  h.push(1, []);
  assert.equal(h.errors(), 1);
  assert.deepEqual(h.received, []);
  h.stop();
});

void it('recovers an open chat only when the server confirms the unblock after a cache transition', () => {
  const h = harness();
  h.push(0, []);
  h.push(1, ['peer']);
  h.push(1, [], true);
  h.push(0, []);
  assert.equal(h.errors(), 1);
  assert.deepEqual(h.received, [['peer']]);
  h.push(1, []);
  assert.deepEqual(h.received, [['peer'], []]);
  h.stop();
});
