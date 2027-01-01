import assert from 'node:assert/strict';
import { once } from 'node:events';
import { connect, createServer } from 'node:http2';
import test from 'node:test';
import { createFirestoreRelay } from './ios-firestore.mjs';

async function listen(server, t) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  return server.address().port;
}

test('the simulator relay separates Listen and Write and preserves refusal trailers', async (t) => {
  const upstream = createServer();
  const sessions = new Set();
  upstream.on('stream', (stream, headers) => {
    sessions.add(stream.session);
    assert.equal(headers.authorization, 'Bearer synthetic');
    if (headers[':path'].endsWith('/Listen')) {
      stream.respond({ ':status': 200 });
      stream.write('ready');
      return;
    }
    assert.equal(headers[':path'], '/google.firestore.v1.Firestore/Write');
    stream.respond({ ':status': 200 }, { waitForTrailers: true });
    stream.on('wantTrailers', () => stream.sendTrailers({ 'grpc-status': '7' }));
    stream.pipe(stream);
  });
  const relay = createFirestoreRelay(await listen(upstream, t));
  const client = connect('http://127.0.0.1:' + (await listen(relay, t)));
  t.after(() => client.destroy());
  const send = (path) =>
    client.request({ ':method': 'POST', ':path': path, authorization: 'Bearer synthetic' });
  const watch = send('/google.firestore.v1.Firestore/Listen');
  watch.write('watch');
  assert.equal(String((await once(watch, 'data'))[0]), 'ready');
  const write = send('/google.firestore.v1.Firestore/Write');
  const trailers = once(write, 'trailers');
  write.end('synthetic frame');
  assert.equal(String((await once(write, 'data'))[0]), 'synthetic frame');
  assert.equal((await trailers)[0]['grpc-status'], '7');
  assert.equal(sessions.size, 2);
  const other = send('/not-firestore');
  other.end();
  assert.equal((await once(other, 'response'))[0][':status'], 404);
  assert.equal(sessions.size, 2);
});
