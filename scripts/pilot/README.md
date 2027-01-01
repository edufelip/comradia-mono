# Local invitation controls

These commands write only to the Firestore emulator on `127.0.0.1:8089` in `demo-comradia`. Cloud project variables do not change that target. A website request does not equal an invitation. Never use real accounts or contacts here.

1. Start the Firebase emulators from `apps/firebase` with `yarn emulators`.
2. Start Expo from `apps/mobile` with `EXPO_PUBLIC_FIREBASE_EMULATOR_HOST=127.0.0.1 yarn web --port 8199`.
3. Sign in with a fictional number. The app should show the invitation notice. Use the synthetic UID from the local Auth emulator for the next commands.
4. From the repository root, run `node scripts/pilot/access.mjs grant UID 60` to grant that UID 60 minutes. The permitted range is 1 to 2880 minutes. Verify onboarding or discovery appears without another sign-in.
5. Run `node scripts/pilot/access.mjs revoke UID`. The member screens should disappear. Refresh and try a protected link to verify that access stays closed.
6. Repeat with a one-minute grant to test expiry, or sign out and use a different synthetic UID to verify isolation.

Run `node --test scripts/pilot/access.test.mjs` for the command tests. See [testing](../../docs/testing.md) for the emulator and browser suites. The local Auth emulator alone cannot exercise asynchronous cleanup in deployed Functions.

## Invitation intake and Auth deletion trigger

The isolated smoke test uses a fresh demo project and temporary HOME. Only two Functions exports run.

1. The website client submits fictional data to `requestPilotInvite` over loopback with a synthetic origin. A stale notice must fail. A duplicate must preserve the original consent and seven-day expiry. The test checks that no user, profile or grant appears and simulates an operator removing the fixture by its exact document version.
2. The test deletes one synthetic Auth user. The `cleanupOnAuthUserDeleted` trigger must remove the user's records and portrait while leaving the peer's profile and portrait intact.

The simulated removal does not test requester verification, mailbox monitoring or automatic TTL deletion. Hosting rewrites, live provider permissions and production configuration also require separate verification. The website stays closed. The Functions tests separately cover retries, relationship cleanup and safety record retention.

Start at the repository root with the locked dependencies installed under both `apps/firebase` and `apps/firebase/functions`. The locked Firebase CLI is suitable for the rules suite but its Functions emulator calls the removed `functions.config()` API. Use a temporary CLI and the project's Node 22 runtime for this test. The example uses the shared Mac build lock, Java 17, Yarn and GNU timeout.

```sh
tools=$(mktemp -d)
npm install --prefix "$tools" --no-audit --no-fund node@22.24.0 firebase-tools@14.27.0
PATH="$tools/node_modules/.bin:$PATH" bash scripts/pilot/cleanup-trigger.sh
```

## Closed landing page

Run `node scripts/pilot/closed-site.mjs` from the repository root to create a fresh temporary directory. It contains a Hosting-only configuration and seven public files. The generator omits the invitation script, test source and review drafts. The two conversation choices work with native HTML disclosures. The content security policy disables script execution, external requests and form submissions. Check the package with `node --test scripts/pilot/closed-site.test.mjs`. Generation does not publish anything or make this a valid legal origin for the app.

# Pilot scorecard

Run `node --test scripts/pilot/scorecard.test.mjs` to check the observation windows and pause rule.
The calculator operates offline. No SDK, tracking, database access or upload is enabled.

For a synthetic example from the repository root, run

```sh
node scripts/pilot/scorecard.mjs <<'JSON'
{
  "asOf": 691200000,
  "accounts": [
    {"key": 1, "signup": 0, "completed": 50000, "firstCard": 51000, "returned": 90000000},
    {"key": 2, "signup": 1000, "completed": 51000, "firstCard": 53000}
  ],
  "pairs": [{"members": [1, 2], "matched": 60000, "firstSends": [64000, 69000]}],
  "reports": 0, "blocks": 0, "unresolved": 0, "exits": 0
}
JSON
```

Expect one mature pair, one reciprocal conversation and two accounts with a chat.
Count each approved cohort separately. Only supply an observed cohort with complete event coverage.
Keep the inputs inside the approved processing environment. Feed them through standard input,
retain the aggregate output only, and keep small groups private. Use disposable integer keys and
milliseconds from the same cohort start. Never use actual account identifiers, contact information,
location, message text, profile answers or political labels. The example is synthetic.

- Include every signup start once. Record profile completion, first eligible card and first return
  to the app if observed. Omit an event only if it did not happen by the cutoff. Unknown measurement
  coverage means leave that cohort unscored.
- Each unique pair supplies its first mutual match time and the first send time for each member
  in order. Use null for no send. A duplicate pair or unrecognized field invalidates the input.
- For the admissions pause, take the first ten signup starts in time order, including unfinished
  profiles. Assign lower keys to earlier starts when timestamps tie. After a full day from each
  signup, count it in `firstTenObserved24h` and count an eligible card within that day in
  `firstTenCards24h`. All deadlines include the exact endpoint. `pauseAdmissions` stays null
  until ten full windows have elapsed, then is true for fewer than five successes. A false
  result only clears this numerical check. Safety stops apply immediately and independently.
- Use firstCard24h / observed24h for first-card reach after completion and replies24h /
  observedReplies24h for replies after the first send. Wait for the full day in each case.
- Use reciprocal7d / maturePairs for conversations within a week of matching. Use
  accountsWithChat7d / matureAccounts and returned7d / matureAccounts for the signup week.
  A pending pair can already contribute to an account observed for seven days.
- Compare maturePairs and reciprocal7d with the respective targets of 10 and 5. `pendingPairs`,
  pendingAccounts and pendingReplies24h count matches, signups and started conversations still
  awaiting their full windows. These results alone cannot authorize another pilot.
- Count each exiting account once. Rates per 100 use pairs with at least one send.
- Include cohort-level reports, blocks, unresolved reports and exits. A zero denominator means
  unavailable. Review unresolved safety incidents independently of the rates.
