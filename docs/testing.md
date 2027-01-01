# Testing

Five test layers, fastest first. Run the cheapest layer that proves your change, and add a test in the layer that owns the behaviour.

| Layer | What it proves | Tool | Where tests live | Command (from the app folder) | Time (local) |
| --- | --- | --- | --- | --- | --- |
| Unit | Pure logic: stores, theme tokens and contrast, translations, locale resolution, backend helpers (`services/backend`) | `node:test` via `tsx` | next to the source: `constants/`, `features/`, `localization/`, `services/` `**/*.test.ts` | `yarn test` | ~1 s |
| Component | Screens and components render and react to taps; routing redirects | Jest + `jest-expo` + React Native Testing Library + `expo-router/testing-library` | `apps/mobile/tests/component/*.test.tsx` | `yarn test:component` (`:coverage` to enforce thresholds) | ~2 s warm, ~10 s cold |
| E2E web | Real user journeys in real browsers (Chromium + WebKit, 390×844 and 320×568, dark mode, pt-BR / es-ES, accessibility tree) | Playwright, against `expo start --web` and the Firebase emulators | `apps/mobile/tests/e2e/*.spec.ts` | `yarn test:e2e` (`:ui` to debug) | ~16 s |
| E2E native | The same journeys on iOS / Android | Maestro | `apps/mobile/.maestro/*.yaml` | `maestro --device <simulator or emulator id> test .maestro` from `apps/mobile`, against a dev build (see "E2E native on iOS" and "E2E native on Android" below) | ~6–10 min, plus any cold bundle build |
| Firebase rules | Every allow and deny in `firestore.rules` and `storage.rules`, plus parity between the rules' option lists and `features/profile/profile-schema.ts` | `node:test` via `tsx` + `@firebase/rules-unit-testing` against the Firestore and Storage emulators | `apps/firebase/tests/*.test.ts` | `yarn test` (starts its own emulators; with them already on `:8089` and `:9199`, run `FIRESTORE_EMULATOR_HOST=127.0.0.1:8089 node --import tsx --test tests/*.test.ts`) | ~1 s |

`yarn test:all` in `apps/mobile` runs typecheck, lint, unit, component (with coverage) and E2E web in that order.

Run `node --test apps/website/index.test.mjs` from the repo root to check the static landing page.

## Invitation checks

Run the [local website intake and account cleanup smoke test](../scripts/pilot/README.md#invitation-intake-and-auth-deletion-trigger) with the Node 22 toolchain. The standard Functions test command runs files sequentially because unrelated test processes can exhaust Firestore emulator transaction locks. The tests for simultaneous deliveries and purchases still race their requests within each file.

The photo journey in `tests/e2e/photos.spec.ts` revokes the viewer's invitation while a chat portrait and draft are open. It checks that the browser releases the portrait URL **before** a reload, then checks readmission and a fresh deep link. That does not invalidate historical Firebase download tokens.

Run the rules and Functions suites with `yarn test` in `apps/firebase`. Existing member fixtures seed explicit grants. The pilot tests keep the same signed-in client while a trusted fixture changes the grant. The browser tests use only emulated Auth and Firestore. No application-side shortcut grants access.

For isolated browser runs on the shared Mac, start in `apps/firebase` with the emulator ports and 8199 free. Firebase owns the emulator lifetime and Playwright starts Metro. Omit the test path to run every browser case. Run the wallet separately with `E2E_GAMIFICATION=1`.

```sh
env -u CI ~/brain/bin/heavy-slot run -- node_modules/.bin/firebase emulators:exec \
  --project demo-comradia --only auth,firestore,storage \
  'cd ../mobile && yarn test:e2e tests/e2e/pilot-access.spec.ts --workers=3 --retries=0'
```

## Transition checks

1. At the repository root run `node --test scripts/pilot/transition-map.test.mjs`. Review new bindings against the [transition map](qa/transition-map.md) before regenerating the inventory.
2. In `apps/mobile` run `yarn test:component --runInBand route-motion safety discover`. Cover same-depth Back, interruption, hidden updates, reduced motion, pending writes and input identity.
3. With local Firebase emulators running, use `yarn test:e2e navigation-motion two-account-smoke --workers=2`. Verify six directed tab changes, direct entry, registration mode and Back, plus remote blocking with both accounts open.
4. For native qualification use a dedicated release build with test data. Check rapid reversals, cancelled back gestures, sheets, keyboard focus and live arrivals while another tab is visible. Repeat with Reduce Motion. Browser and component passes cannot establish native frame timing.

### Frame-by-frame browser checks

From `apps/mobile`, build a temporary web export with the Atlas in-memory backend. Use the installed Playwright Chromium and WebKit browsers. The server binds to loopback port 8401. Never distribute this build.

```bash
work=$(mktemp -d)
export COMRADIA_MOTION_SITE="$work/site"
~/brain/bin/heavy-slot run -- timeout -k 10s 260s env COMRADIA_ATLAS=1 CI=1 APP_VARIANT=dev EXPO_PUBLIC_FIREBASE_EMULATOR_HOST=127.0.0.1 \
  yarn expo export --platform web --output-dir "$COMRADIA_MOTION_SITE" --max-workers 2 &&
~/brain/bin/heavy-slot run -- timeout -k 10s 320s yarn playwright test -c playwright.motion.config.ts
```

The nine journeys run in each engine with motion enabled and reduced. The test starts sampling on pointer down and checks direction, intermediate frames, settled position, tab travel, sheet exit and input continuity. Inspect the JSON attachments in `$work/site-motion.json` for the measured frames. Failed test traces are in `$work/site-motion-results`. These are synthetic sessions at 390 × 844. External providers, physical device performance and production data are outside this suite.

## Bloodwright screen checks

Run the optional [Bloodwright](https://github.com/Thimorrow/bloodwright) suite with Node 24.15 and the pinned runner below. It checks 26 synthetic scenarios at four widths. It exercises navigation, loading and recovery, safety, chat and form actions. The static Atlas export uses a local fake backend. Keep it on loopback and out of distribution builds. Use the regular Playwright suite for Firebase and multi-account behavior.

The packaged closed page adds three widths per browser on loopback port 8599. It checks both conversation choices, absence of signup controls, local GET requests and horizontal fit. The separate website suite adds five scenarios at three widths per browser. It intercepts every request to a fictional origin and serves the actual site files, injecting synthetic settings into the browser copy only. It checks closed enrollment, age and consent, retry, closure during signup and stale notices. The Firestore emulator tests in `apps/firebase/functions/tests/pilot.test.ts` separately verify storage, duplicates, expiration and operator withdrawal.

The admin suite mounts the six operator sections with a synthetic client, including a pending lookup. It checks member changes, simulation results, reports and 320/1024 px layouts. It does not exercise sign-in, claims, App Check or any real operation. Install the admin app's locked dependencies before bundling the test entry point.

The five Portuguese review pages are private, marked drafts. They are generated outside the deployable website using the Markdown parser from the Firebase app's locked dependencies. The additional suite checks headings, notices, navigation and horizontal overflow at 320 and 1024 px. It intercepts all browser requests. The support, deletion and child safety contacts still require confirmation.

On the shared macOS development host with `heavy-slot` and GNU `timeout`, start in `apps/mobile`. Use free ports 8399 and 8599 and a fresh directory outside the project so the runner does not pick up the emulator configuration.

```sh
(
set -eu
work=$(mktemp -d)
export WEBSITE_DIR="$(cd ../website && pwd)"
node --test ../../scripts/pilot/review-pages.test.mjs
node ../../scripts/pilot/review-pages.mjs
export REVIEW_DIR="$(cd ../../outputs/comradia-review && pwd)"
closed=$(node ../../scripts/pilot/closed-site.mjs)
cp ../../scripts/pilot/closed-site.spec.ts ../../scripts/pilot/review-pages.spec.ts "$work/"
cp tests/bloodwright/pilot.spec.ts ../../scripts/pilot/website.spec.ts ../../scripts/pilot/admin.spec.ts "$work/"
../admin/node_modules/.bin/esbuild ../admin/tests/ops.fixture.tsx --bundle --jsx=automatic \
  --outfile="$work/ops.js" --minify
COMRADIA_ATLAS=1 EXPO_PUBLIC_FIREBASE_EMULATOR_HOST=127.0.0.1 CI=1 \
  ~/brain/bin/heavy-slot run -- yarn expo export --platform web --output-dir "$work/site" --max-workers 2
cd "$work"
npm install --ignore-scripts --no-audit --no-fund bloodwright@0.2.0
export PW_BROWSER_DIR="$work/browsers"
node_modules/.bin/bloodwright install chromium
node_modules/.bin/bloodwright install webkit
node_modules/.bin/bloodwright install firefox
python3 -m http.server 8399 --bind 127.0.0.1 --directory site &
server=$!
python3 -m http.server 8599 --bind 127.0.0.1 --directory "$closed/public" &
landing=$!
trap 'kill "$server" "$landing" 2>/dev/null || true' EXIT
curl --retry 4 --retry-connrefused --fail --silent --output /dev/null http://127.0.0.1:8599/
curl --retry 4 --retry-connrefused --fail --silent --output /dev/null http://127.0.0.1:8399/
for browser in chromium webkit firefox; do
  ~/brain/bin/heavy-slot run -- timeout -k 10s 240s node_modules/.bin/bloodwright test \
    --browser "$browser" -j 2 --reuse-browser --timeout 14000 pilot.spec.ts website.spec.ts admin.spec.ts review-pages.spec.ts closed-site.spec.ts
done
)
```

## E2E native on iOS

Maestro drives a dev build on a booted simulator. Continuous Native Generation means `ios/` is
generated and git-ignored, so build it once and reuse it:

```bash
cd apps/mobile
npx expo prebuild --platform ios           # once, and after any native config change
npx expo run:ios --device <udid> --no-bundler
```

Use separate terminals in `apps/mobile`. Start fresh, disposable Firebase emulators first.
Each concurrent Firebase CLI session needs separate ports and its own temporary directory
because Storage uses a shared directory under `TMPDIR`.

```bash
# Terminal 1
TMPDIR="$(mktemp -d)" yarn --cwd ../firebase emulators

# Terminal 2
node scripts/testing/ios-firestore.mjs

# Terminal 3
EXPO_PUBLIC_FIREBASE_EMULATOR_HOST=127.0.0.1 EXPO_PUBLIC_IOS_FIRESTORE_RELAY=1 \
  npx expo start --dev-client --port 8085

# Terminal 4, after the servers are ready
GCLOUD_PROJECT=comradia-dev node ../firebase/scripts/seed.mjs
maestro --device <udid> test .maestro
```

Stop the three servers after testing. With the direct iOS simulator connection, the initial
profile write sometimes stalled while the invitation listener was open. The opt-in relay
forwards each Firestore RPC over its own HTTP/2 connection from `127.0.0.1:18090` to
`127.0.0.1:8089`. It forwards the SDK credentials and database response without adding
privileges. The fixture scripts still use Firestore directly. Check the relay with
`node --test scripts/testing/ios-firestore.test.mjs`. Omit the flag and relay to test the
direct transport. Android and web always use 8089.

Run the entire `.maestro` directory in order with fresh Auth and Firestore emulators.
The five flows share fixture accounts and end signed out.

1. Open Welcome.
2. Reject an incorrect verification code, sign in and admit the first fixture member.
3. Finish onboarding, including Back and the saved answers.
4. Register a second member and check an unreciprocated like, an empty Matches list, the end of the deck and sign-out.
5. Sign back in as the first member. The host script `scripts/peer.js` adds an incoming like from seeded Lucas on loopback only. The app must create the mutual match and persist the outgoing message before the fixture supplies a reply. Restart the app, reopen Matches and check both messages.

Each fresh phone sign-in must show `pilot-restricted` before onboarding. Maestro runs
`scripts/grant-pilot.js` on the Mac. It looks up the exact fixture phone in Auth
(`127.0.0.1:9099`, `demo-comradia`) and writes a one-hour `pilotAccess/{uid}` grant
in both Firestore emulator namespaces on `127.0.0.1:8089`. The same session must reach onboarding.
Use fresh disposable emulator data so a previous grant cannot skip the restriction.
Run `node --test .maestro/fixture.test.mjs` from `apps/mobile` for offline checks.

On the shared Mac, wrap the build and Maestro in `~/.claude/bin/mobile-lock run -- <command>`
and keep Metro on 8085: 8081 and 8199 belong to other runs.

Native gotchas:

- **Keep simulator signing enabled.** For a local Xcode simulator build use
  `CODE_SIGNING_ALLOWED=YES CODE_SIGN_IDENTITY=-` with the simulator SDK. Disabling signing
  stripped the simulated entitlements in the audit build. Expo Notifications reported a
  Keychain error and Apple sign-in failed before presenting the system account prompt.
  A signed simulator build still needs a configured test account for provider authorization.
- **Firebase pods stay static libraries.** `forceStaticLinking` in `app.config.ts` keeps
  `RNFBApp`/`Auth`/`Crashlytics`/`Firestore` out of the static frameworks, otherwise the
  compile fails with "include of non-modular header inside framework module" (expo/expo#39607).
- **Check the native Firebase project ID before seeding.**
  The iOS SDK takes the project id from `GoogleService-Info.plist`, so the app reads and
  writes `projects/comradia-dev` on `:8089` (the web build and the Playwright suite use
  `demo-comradia`). Seed and inspect that project: `GCLOUD_PROJECT=comradia-dev` for
  `seed.mjs`, and `/v1/projects/comradia-dev/...` for REST reads. Auth codes are still read
  from `demo-comradia` (`scripts/sms-code.js`).
- **`clearState` does not reset the session.** It wipes the Metro URL the dev client saved, and
  it does not clear the iOS Keychain where Firebase Auth keeps the user. Every flow starts with
  `subflows/launch.yaml` instead: it restarts the app and signs out from the restricted screen or Discover. Onboarding has
  no sign-out, so `welcome.yaml` finishes onboarding first when a stopped run left one open.
- **The first screen read after a launch can abort the flow.** While the dev client swaps its
  loading view for the app, iOS fails the snapshot (`kAXErrorInvalidUIElement`), and Maestro
  stops the flow even inside `retry` or with `optional`. `subflows/launch.yaml` waits 3 s
  (`scripts/settle.js`) before its first check. It allows up to two minutes for a cold Metro build.
- **Some fields have no Done key.** The birthday number pad and the multiline answer can't be
  closed with `hideKeyboard`; the onboarding screens close the keyboard on drag, so the flows
  swipe a little instead.
- **The code field is invisible to automation.** `CodeField` puts the real `TextInput` at
  `opacity: 0`, which iOS drops from the accessibility tree: `id: verify-code-input` cannot be
  tapped or asserted. The flows type into the auto-focused field and assert the visible copy.
- **The simulator needs an Apple Account for Apple sign-in.** Without one, tapping Apple shows
  the system "Sign in to your Apple Account" prompt and the request fails, so the app shows its
  generic error — the cancel path can only be checked on a device.

## E2E native on Android

Same flows, same order, one set of YAML files. Build the dev APK once and reuse it. The app has
no `expo-dev-client`: it is a plain debug build that loads its bundle from Metro.

```bash
cd apps/mobile
export ANDROID_HOME=$HOME/Library/Android/sdk
npx expo prebuild -p android               # once, and after any native config change
EXPO_PUBLIC_FIREBASE_EMULATOR_HOST=10.0.2.2 \
  ~/.claude/bin/mobile-lock run -- npx expo run:android --no-bundler
```

For a **bundled development APK** that runs without Metro, set
`APP_VARIANT=dev` and `EXPO_PUBLIC_FIREBASE_EMULATOR_HOST=10.0.2.2` during both
Android prebuild and Gradle assembly. The release manifest otherwise refuses local Firebase
HTTP requests. Only the Android emulator bridge gets a cleartext exception. Regenerate
the manifest without that host before building for a different target. Never distribute
the emulator APK.

Metro uses 8086 (8085 is the iOS one) and the emulator host `10.0.2.2` (the emulator's name for
this Mac). The debug build asks for `10.0.2.2:8081` unless told otherwise, so point it at 8086
once, then relaunch:

```bash
EXPO_PUBLIC_FIREBASE_EMULATOR_HOST=10.0.2.2 npx expo start --port 8086
adb reverse tcp:8086 tcp:8086
adb shell am force-stop com.edufelip.comradia.dev
adb shell "run-as com.edufelip.comradia.dev sh -c 'mkdir -p shared_prefs; echo \"<map><string name=\\\"debug_http_host\\\">localhost:8086</string></map>\" > shared_prefs/com.edufelip.comradia.dev_preferences.xml'"
adb shell monkey -p com.edufelip.comradia.dev 1     # or agent-device: open com.edufelip.comradia.dev --relaunch
```

Then run against fresh, disposable emulators:

```bash
adb shell cmd locale set-app-locales com.edufelip.comradia.dev --locales en-US
GCLOUD_PROJECT=demo-comradia node ../firebase/scripts/seed.mjs --clear
curl -X DELETE -H 'Authorization: Bearer owner' \
  http://127.0.0.1:9099/emulator/v1/projects/demo-comradia/accounts
~/.claude/bin/mobile-lock run -- ~/brain/bin/heavy-slot run -- maestro --device emulator-5554 test .maestro
```

The Android leg of `onboarding.yaml` opens and cancels filters, switches between all six
ordered tab pairs, reselects Profile, cancels profile editing and uses system Back to leave
the blocked list and the legal draft sheet. Use a dev build with bundled drafts and
three-button navigation for the regression check. After scrolling the last onboarding
step, **Start swiping** must stay above Home and open the deck. These checks verify
destinations. Review a recording separately for timing and reduced motion.

Release your own interactive inspector before Maestro takes over the emulator.
Android permits only one UI automation service at a time. If another session is using
the emulator, select a free emulator instead.

The Android demo configuration uses `demo-comradia`, as does the Storage emulator for its cross-service lookup. Check the data with `GET /v1/projects/demo-comradia/databases/(default)/documents/profiles`
(header `Authorization: Bearer owner`) lists the seed plus one new profile per sign-up.

Gotchas:

- **The Crashlytics config plugin is required.** `@react-native-firebase/crashlytics` is linked
  natively, and without its plugin in `app.config.ts` the APK dies at startup with "The
  Crashlytics build ID is missing".
- **The app locale must be English.** The flows assert English copy and the emulator is set to
  Portuguese (Brazil); the `set-app-locales` line above changes this app only.
- **Leave the emulator animations on.** With the animation scales at 0 (a common test setting)
  Reanimated logs a reduced-motion warning, and the LogBox toast it raises covers "I already have
  an account" at the bottom of Welcome, so the tap lands on the toast. Reset with
  `adb shell settings put global animator_duration_scale 1` (and `transition_animation_scale`,
  `window_animation_scale`).
- **Tab names differ.** iOS reads `Profile, tab, 3 of 3`, Android reads the label `Profile`. The
  flows match `Profile(, tab, 3 of 3)?`.
- **Back on S2 keeps the scroll offset on Android**, iOS starts at the top, so `onboarding.yaml`
  scrolls up to `vibe-bookworm` before asserting it.
- **Same as iOS:** the flows are not independent (a stopped run can leave a session on
  onboarding, which `welcome.yaml` finishes), and the SMS and grant scripts run on the Mac.
  Keep their loopback URLs even when Metro uses `10.0.2.2`.

## CI

Start each workflow from **Actions → Run workflow** and select the branch. Opening or updating a PR, pushing a commit and merging do not trigger GitHub Actions. There are no scheduled runs.

| Workflow | What runs |
| --- | --- |
| All tests except native UI | Mobile types, lint, formatting, unit, component coverage, Atlas helpers, full Playwright journeys and the isolated Cravos suite, Firebase rules and Functions, admin tests and build, website and CI tooling tests |
| Ashnazg Android smoke | Signed-out phone navigation on a disposable Android emulator |
| Ashnazg iOS smoke | Signed-out navigation on the private simulator host. Only `edufelip` can dispatch or retry from `develop`. A skipped job provides no device evidence. |
| Firebase App Distribution | Android, iOS or both dev builds for testers |
| Play Store and TestFlight | Android, iOS or both signed production builds |

To test a PR, run **All tests except native UI** on the latest PR branch commit. The **E2E (Playwright web)** result covers both browser jobs. These checks are optional for merging into `develop`. Never run signing workflows on untrusted code.

### Store releases

Configure the GitHub `production` environment for trusted release refs and store the secrets below there. Verify the store records, production Firebase services and signing permissions before dispatch. Choose a positive build number higher than previous uploads. The app version comes from `apps/mobile/app.json`.

| Secret | Value |
| --- | --- |
| `PROD_ENV_FILE` | Production public variables following `apps/mobile/.env.example`, one assignment per line, for `comradia-prod` without emulator or debug settings |
| `FIREBASE_PROD_GOOGLE_SERVICES_JSON`, `FIREBASE_PROD_GOOGLE_SERVICE_INFO_PLIST` | Raw native production configuration for `com.edufelip.comradia` |
| `PLAY_KEYSTORE_BASE64`, `PLAY_STORE_PASSWORD`, `PLAY_KEY_ALIAS`, `PLAY_KEY_PASSWORD` | Base64 upload keystore and credentials |
| `PLAY_SERVICE_ACCOUNT_JSON` | Raw service account JSON with Google Play release access |
| `IOS_TEAM_ID`, `IOS_STORE_CERT_P12_BASE64`, `IOS_STORE_CERT_PASSWORD`, `IOS_STORE_PROFILE_BASE64` | Apple team, base64 distribution certificate, password and base64 App Store profile |
| `ASC_PRIVATE_KEY_BASE64`, `ASC_KEY_ID`, `ASC_ISSUER_ID` | Base64 App Store Connect team API key (.p8), key ID and issuer ID |

Google Play defaults to internal testing. Selecting **production** submits a completed release to the production track. TestFlight uploads the archive for Apple processing. Tester assignment and App Store review are separate steps. The platforms run independently. If only one fails, select that platform on retry.

### App Distribution builds

Use **Actions → Firebase App Distribution → Run workflow** and select a platform. The iOS job requires the repository variable `IOS_CI_ENABLED=true`.

Both jobs run `expo prebuild` for the dev variant (`com.edufelip.comradia.dev`, Firebase project `comradia-dev`) and upload with the `app-distribution-ci` service account (App Distribution Admin on `comradia-dev`). Testers in the App Distribution group `base-group` get each build.

| Secret | Holds |
| --- | --- |
| `ENV_FILE` | the dev `apps/mobile/.env` (see `.env.example`); emulator hosts are rejected |
| `FIREBASE_DEV_GOOGLE_SERVICES_JSON`, `FIREBASE_DEV_GOOGLE_SERVICE_INFO_PLIST` | the dev native Firebase config files (docs/architecture.md, "Environments") |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | a key for `app-distribution-ci@comradia-dev.iam.gserviceaccount.com` |
| `IOS_TEAM_ID`, `IOS_ADHOC_CERT_P12_BASE64`, `IOS_ADHOC_CERT_PASSWORD`, `IOS_ADHOC_PROFILE_BASE64` | the Apple team, an Apple Distribution certificate and its password, and an Ad Hoc profile for `com.edufelip.comradia.dev` with Push Notifications and Sign in with Apple |

Only devices listed in the Ad Hoc profile can install the iOS build. To add an iPhone, register its UDID in the Apple Developer portal, regenerate the profile, and replace `IOS_ADHOC_PROFILE_BASE64`. The iOS job switches the APNs and App Attest entitlements to `production`, the environment an Ad Hoc build runs in.

## Rules

- **Coverage gate.** `jest.component.config.cjs` fails the run below 95% statements / functions / lines and 75% branches (global). Today: 99.5% lines, 79.5% branches. Raise the numbers when coverage grows; never lower them to land a change.
- **Query like a user.** Find elements by role, accessible name, text or `testID`, never by snapshot or style. Web maps `testID` to `data-testid`.
- **No sleeps.** Wait for a visible state (`expect(...).toBeVisible()`, `findBy*`), never a fixed timeout.
- **State resets.** `tests/component/setup.ts` resets the session and discovery stores before each test. Reset any new store there too. The rules tests call `clearFirestore()` between tests.
- **A bug you can't fix now** gets a failing test marked as expected-to-fail with a one-line reason: `test.failing` (Jest) or `test.fail` (Playwright). Once the bug is fixed, these turn the run red ("unexpected pass"), which tells you to remove the marker. The node runner only has skip (`{ skip: '...' }`, `it.skip`), which stays quiet, so search for `skip` when you fix a bug.
- **New screen checklist:** a component test for its render and taps, an E2E journey that reaches it, its strings in all three locales (the unit test checks key parity), and a Maestro flow when it has a native-only behaviour.
- **New rule checklist:** a test in `apps/firebase/tests` for the allow and for each deny it adds. Write documents with `serverTimestamp()`: the rules compare `updatedAt` to `request.time`, and only a server timestamp resolves to it.

## Gotchas

- The Firebase emulators need Java 17 or newer. firebase-tools is pinned to 13 because 14+ requires Java 21.
- `apps/firebase/.yarnrc` sets `ignore-engines`: `@firebase/rules-unit-testing` 6 declares Node 24, and yarn 1 would otherwise refuse to install it on the Node 22 that the rules workflow uses.
- Each rules test file deploys `firestore.rules` to its own `demo-comradia-rules-*` project before it runs, so parallel files never clear each other's documents or the `demo-comradia` profiles the E2E suite seeds. A project with no deployed ruleset is open, so `tests/helpers.ts` fails the file when the deployment did not land.
- Component tests replace the Firebase backend with the in-memory fake in `tests/component/mocks/backend.ts`: `fakeBackend` signs a user in, seeds profiles, fails the next call with a `BackendErrorCode`, and records what the screen wrote.
- The Storage emulator runs on port 9199 with bucket `demo-comradia.appspot.com`. E2E tests check files with its REST API and the admin header `Authorization: Bearer owner` (`tests/e2e/support/storage.ts`). Test portraits are `tests/e2e/fixtures/portrait-*.jpg`.
- The E2E suite reads the SMS code from the auth emulator's REST API (`latestSmsCode` in `tests/e2e/support/firebase.ts`); it is not delivered anywhere.
- Discover is `/discover` (`discover-like`, `discover-pass`, `discover-refresh`); a test that lands on `/` follows the session redirect first.
- `expo-router/testing-library`'s `renderRouter` still assumes React Native Testing Library 13's synchronous render. Keep the returned value and `await` it; wrapping it in an `async` helper drops `getPathname`. See `renderWelcome` in `tests/component/welcome.test.tsx`.
- Reanimated 4's shipped Jest mock lacks `useReducedMotion`, so `tests/component/mocks/reanimated.ts` stands in for both module ids.
- On web, `accessible={false}` does not hide a view from screen readers; add `aria-hidden` to decorative art. `tests/e2e/a11y.spec.ts` checks it.
- The E2E server runs on port 8199 and is reused locally if already running. With `CI=1` it starts fresh and retries failures twice.
- `CI=1` also turns off Metro's file watching. Never leave a server started with `CI=1` running on 8199 while you edit code: it keeps serving the old bundle. Start a long-lived local one with `EXPO_PUBLIC_FIREBASE_EMULATOR_HOST=127.0.0.1 BROWSER=none npx expo start --web --port 8199`.
- Hooks under `hooks/` import `react-native`, which the `tsx` unit runner cannot load. Test pure logic by moving it into a React Native-free module under `features/`, `constants/` or `services/`, or test the hook in the component layer.

## Known gaps

From `docs/architecture.md` "Deferred" and "Costs":

- **Real SMS:** `comradia-dev` sends real, paid SMS to any number in any region. Tests use the emulator or the two owner-set Firebase test numbers (code `123456`; listed in the Firebase console, not here), which never send an SMS.
- **Match and message notifications.** Functions tests use the real Admin Firestore adapter with a captured FCM transport; they do not prove provider delivery. Install `apps/firebase/functions` dependencies before running `apps/firebase yarn test`. See [notification validation](notifications.md) for native and provider checks.
- **Voice intros.** Photos run on the emulator in tests; `comradia-dev` has a real bucket since 2026-11-12.
- **Age recompute, ranking by shared passions and distance:** a Cloud Function.
- **App Check.** Account deletion, blocking and reporting are implemented in `apps/mobile` (S12 and S11).
- **Website early access.** The public package keeps enrollment closed. The local emulator smoke test covers the invitation request endpoint. Live intake, the withdrawal mailbox and scheduled expiry still need separate validation.

### Browser handoff and native coverage

- `sign-in.spec.ts` › Google popup (Chromium projects). The widget posts the result to an iframe on the opener. Wait for the Auth emulator iframe to establish its message channel, then submit and wait for the restricted account before granting access. The channel check reads the emulator widget’s parentContainer variable. Recheck this name when updating firebase-tools. No test-level retries are configured. The phone signup case also covers granting access before the first invitation notice and revoking it as soon as onboarding opens.
- **Native E2E** uses an emulator peer for the incoming like and reply. Simultaneous sessions on two physical devices and notification delivery remain separate checks.
