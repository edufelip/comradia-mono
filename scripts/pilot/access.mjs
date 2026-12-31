import { pathToFileURL } from 'node:url';

// Deliberately ignore cloud environment variables and never follow redirects.
const base =
  'http://127.0.0.1:8089/v1/projects/demo-comradia/databases/(default)/documents/pilotAccess/';

export async function setLocalAccess(args, send = fetch) {
  const [action, uid, minutes] = args;
  const grant = action === 'grant';
  if (
    !uid ||
    !/^[A-Za-z0-9_-]{1,128}$/.test(uid) ||
    !(grant
      ? args.length === 3 && /^[1-9]\d{0,3}$/.test(minutes) && Number(minutes) <= 2880
      : action === 'revoke' && args.length === 2)
  ) {
    throw new Error(
      'Usage: node scripts/pilot/access.mjs grant UID MINUTES (1–2880) or revoke UID',
    );
  }
  const expiresAt = new Date(Date.now() + (grant ? Number(minutes) * 60000 : 0)).toISOString();
  const response = await send(base + uid, {
    method: 'PATCH',
    redirect: 'error',
    signal: AbortSignal.timeout(5000),
    headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fields: { active: { booleanValue: grant }, expiresAt: { timestampValue: expiresAt } },
    }),
  });
  if (!response.ok) throw new Error('Local Firestore returned HTTP ' + response.status);
  return grant ? 'Local access granted until ' + expiresAt : 'Local access revoked';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    console.log(await setLocalAccess(process.argv.slice(2)));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
