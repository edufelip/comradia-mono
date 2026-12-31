// Maestro runs on the host. Never use the device's host or project overrides here.
const number = PHONE_NUMBER;
if (number !== '+5511987654321' && number !== '+5511912345678') {
  throw new Error('Expected a Maestro fixture phone');
}

const headers = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
const lookup = http.post(
  'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/demo-comradia/accounts:lookup',
  { headers, body: JSON.stringify({ phoneNumber: [number] }) },
);
if (lookup.status !== 200) throw new Error('Auth emulator lookup failed: ' + lookup.status);
const accounts = (JSON.parse(lookup.body).users || []).filter(
  (user) => user.phoneNumber === number,
);
const uid = accounts.length === 1 && accounts[0].localId;
if (typeof uid !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(uid)) {
  throw new Error('Expected one matching Auth emulator UID');
}

// The iOS dev plist selects comradia-dev. The Android demo configuration and
// the Storage emulator's cross-service grant lookup both use demo-comradia.
for (const project of ['comradia-dev', 'demo-comradia']) {
  const database = 'projects/' + project + '/databases/(default)';
  const grant = http.post('http://127.0.0.1:8089/v1/' + database + '/documents:commit', {
    headers,
    body: JSON.stringify({
      writes: [
        {
          update: {
            name: database + '/documents/pilotAccess/' + uid,
            fields: {
              active: { booleanValue: true },
              expiresAt: { timestampValue: new Date(Date.now() + 3600000).toISOString() },
            },
          },
        },
      ],
    }),
  });
  if (grant.status !== 200) throw new Error('Firestore emulator grant failed: ' + grant.status);
}
