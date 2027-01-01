import assert from 'node:assert/strict';
import test from 'node:test';
import { setLocalAccess } from './access.mjs';

test('writes only the named local fixture and makes expiry explicit', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 0 });
  for (const active of [true, false]) {
    const args = active ? ['grant', 'demo-a', '60'] : ['revoke', 'demo-a'];
    await setLocalAccess(args, async (url, options) => {
      assert.equal(
        url,
        'http://127.0.0.1:8089/v1/projects/demo-comradia/databases/(default)/documents/pilotAccess/demo-a',
      );
      assert.equal(options.method, 'PATCH');
      assert.equal(options.redirect, 'error');
      assert.deepEqual(JSON.parse(options.body).fields, {
        active: { booleanValue: active },
        expiresAt: { timestampValue: new Date(active ? 3600000 : 0).toISOString() },
      });
      return { ok: true };
    });
  }
});
test('invalid commands cannot send a request', async () => {
  let requests = 0;
  for (const args of [
    [],
    ['grant', 'a'],
    ['grant', 'a', '0'],
    ['grant', 'a', '2881'],
    ['grant', 'a', '1.5'],
    ['revoke', 'a', '60'],
    ['grant', '../b', '60'],
    ['grant', 'a?foo', '60'],
    ['list', 'a'],
  ]) {
    await assert.rejects(
      setLocalAccess(args, () => {
        requests++;
      }),
      /Usage/,
    );
  }
  assert.equal(requests, 0);
});
test('rejects failed emulator writes', async () => {
  await assert.rejects(
    setLocalAccess(['revoke', 'demo-a'], async () => ({ ok: false, status: 403 })),
    /HTTP 403/,
  );
});
