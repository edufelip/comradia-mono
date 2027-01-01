// A seeded peer on the local emulator supplies only the first like and reply.
// The app must create the match and send its own message.
const phone = '+5511987654321';
const peer = 'seed-lucas';
const headers = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
const lookup = http.post(
  'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/demo-comradia/accounts:lookup',
  { headers, body: JSON.stringify({ phoneNumber: [phone] }) },
);
if (lookup.status !== 200) throw new Error('Fixture lookup failed');
const accounts = (JSON.parse(lookup.body).users || []).filter((user) => user.phoneNumber === phone);
const uid = accounts.length === 1 && accounts[0].localId;
if (typeof uid !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(uid)) {
  throw new Error('Expected one returning fixture member');
}
const root = 'http://127.0.0.1:8089/v1/';
const databases = ['comradia-dev', 'demo-comradia']
  .map((project) => 'projects/' + project + '/databases/(default)/documents')
  .filter((db) => http.get(root + db + '/profiles/' + uid, { headers }).status === 200);
if (databases.length !== 1) throw new Error('Expected one local profile namespace');
const db = databases[0];
const match = 'matches/' + [uid, peer].sort().join('_');
const createdAt = { timestampValue: new Date().toISOString() };
function create(path, fields) {
  return { update: { name: db + '/' + path, fields }, currentDocument: { exists: false } };
}
let writes;
if (ACTION === 'like') {
  writes = [
    create('likes/' + uid + '/from/' + peer, { createdAt }),
    create('users/' + peer + '/swipes/' + uid, { direction: { stringValue: 'like' }, createdAt }),
  ];
} else if (ACTION === 'reply') {
  const response = http.get(root + db + '/' + match + '/messages', { headers });
  const messages = response.status === 200 && JSON.parse(response.body).documents;
  if (
    !messages ||
    !messages.some(
      ({ fields }) =>
        fields.from.stringValue === uid && fields.text.stringValue === 'Coffee on Saturday?',
    )
  )
    throw new Error('The app has not persisted its message');
  writes = [
    create(match + '/messages/fixture-reply', {
      from: { stringValue: peer },
      text: { stringValue: 'See you at the market' },
      createdAt,
    }),
  ];
} else throw new Error('Unknown fixture action');
const result = http.post(root + db + ':commit', { headers, body: JSON.stringify({ writes }) });
if (result.status !== 200) throw new Error('Peer fixture write failed: ' + result.status);
