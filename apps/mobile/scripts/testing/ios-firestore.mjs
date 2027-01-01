// Local iOS simulator only. Some simulator/Netty combinations stall the first
// Write on a long-lived Listen connection. Give each RPC its own upstream
// HTTP/2 connection. Forward the SDK's credentials and gRPC result unchanged.
import { connect, constants, createServer } from 'node:http2';
import { pathToFileURL } from 'node:url';

export function createFirestoreRelay(emulatorPort = 8089) {
  const server = createServer();
  server.on('stream', (client, headers) => {
    const method = headers[':path'] ?? '';
    if (
      headers[':method'] !== 'POST' ||
      !/^\/google\.firestore\.v1\.Firestore\/[A-Za-z]+$/.test(method)
    ) {
      client.respond({ ':status': 404 }, { endStream: true });
      return;
    }
    const authority = '127.0.0.1:' + emulatorPort;
    const session = connect('http://' + authority);
    const request = session.request({ ...headers, ':authority': authority });
    let trailers;
    const fail = () => {
      if (!client.closed && !client.destroyed) client.close(constants.NGHTTP2_INTERNAL_ERROR);
    };
    session.on('error', fail);
    request.on('error', fail);
    client.on('error', () => session.destroy());
    client.on('close', () => session.destroy());
    request.on('response', (response) => {
      if (client.closed || client.destroyed) return;
      // A trailers-only response already carries the gRPC status.
      client.respond(response, { waitForTrailers: response['grpc-status'] === undefined });
    });
    request.on('trailers', (value) => {
      trailers = value;
    });
    client.on('wantTrailers', () => {
      if (client.closed || client.destroyed) return;
      if (trailers?.['grpc-status'] === undefined) return fail();
      client.sendTrailers(trailers);
    });
    client.pipe(request);
    request.pipe(client);
  });
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  createFirestoreRelay().listen(18090, '127.0.0.1', () => {
    console.log('iOS simulator Firestore listening on 127.0.0.1:18090 → 127.0.0.1:8089');
  });
}
