#!/usr/bin/env bash
# This isolated test needs Node 22 and Firebase CLI 14.27.0. See README.md.
set -eu
cd "$(dirname "$0")/../../apps/firebase"
root=$PWD
if [[ $(node -p 'process.versions.node.split(".")[0]') != 22 ]]; then
  echo 'Use Node 22 for the isolated cleanup test. See scripts/pilot/README.md.' >&2
  exit 1
fi
cli=$(command -v firebase) || { echo 'Missing Firebase CLI. See scripts/pilot/README.md.' >&2; exit 1; }

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir "$work/functions"
cat > "$work/functions/.env" <<'ENV'
REPORT_ALERT_UIDS=synthetic-unused
PILOT_OPEN=true
PILOT_ORIGIN=https://pilot.example
PILOT_RETENTION_DAYS=7
PILOT_NOTICE_VERSION=emulator-1
ENV
echo "GAM_PAIR_SALT=synthetic-only" > "$work/functions/.secret.local"
cp functions/package.json "$work/functions/"
ln -s "$root/functions/node_modules" "$work/functions/node_modules"
cp firestore.rules storage.rules firestore.indexes.json "$work/"
build=(yarn build --outDir "$work/functions/lib")
if [[ -x "$HOME/brain/bin/heavy-slot" ]]; then
  build=("$HOME/brain/bin/heavy-slot" run -- "${build[@]}")
fi
(cd functions && "${build[@]}")
# Expose only the two tested exports. Fixture writes must never dispatch alerts.
cat > "$work/functions/smoke.cjs" <<'JS'
const app = require('./lib/index.js');
exports.cleanupOnAuthUserDeleted = app.cleanupOnAuthUserDeleted;
exports.requestPilotInvite = app.requestPilotInvite;
JS
cp "$root/../website/pilot.mjs" "$work/functions/"
node -e 'const fs = require("node:fs"), path = process.argv[1]; const pkg = require(path); pkg.main = "smoke.cjs"; fs.writeFileSync(path, JSON.stringify(pkg));' "$work/functions/package.json"
export SMOKE_BASE=$((28000 + RANDOM % 98 * 10))
export SMOKE_PROJECT="demo-cleanup-$SMOKE_BASE"
node > "$work/firebase.json" <<'JS'
const config = require('./firebase.json');
const base = Number(process.env.SMOKE_BASE);
const e = config.emulators;
for (const [i, name] of ['auth','firestore','storage','functions','hub','logging','eventarc','tasks'].entries()) {
  e[name] = { host: '127.0.0.1', port: base + i };
}
e.firestore.websocketPort = base + 8;
console.log(JSON.stringify(config));
JS
cp "$root/../../scripts/pilot/cleanup-trigger.cjs" "$work/functions/"
cd "$work"
env -i PATH="$PATH" HOME="$work" JAVA_HOME="${JAVA_HOME:-}" CI=true GCE_METADATA_HOST=127.0.0.1:1 METADATA_SERVER_DETECTION=none \
  FIREBASE_EMULATORS_PATH="$HOME/.cache/firebase/emulators" \
  SMOKE_BASE="$SMOKE_BASE" SMOKE_PROJECT="$SMOKE_PROJECT" \
  timeout -k 10s 120s "$cli" emulators:exec \
  --project "$SMOKE_PROJECT" --only auth,functions,storage,firestore 'node functions/cleanup-trigger.cjs'
