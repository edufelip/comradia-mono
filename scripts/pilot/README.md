# Local invitation controls

These commands write only to the Firestore emulator on `127.0.0.1:8089` in `demo-comradia`. Cloud project variables do not change that target. A website request does not equal an invitation. Never use real accounts or contacts here.

1. Start the Firebase emulators from `apps/firebase` with `yarn emulators`.
2. Start Expo from `apps/mobile` with `EXPO_PUBLIC_FIREBASE_EMULATOR_HOST=127.0.0.1 yarn web --port 8199`.
3. Sign in with a fictional number. The app should show the invitation notice. Use the synthetic UID from the local Auth emulator for the next commands.
4. From the repository root, run `node scripts/pilot/access.mjs grant UID 60` to grant that UID 60 minutes. The permitted range is 1 to 2880 minutes. Verify onboarding or discovery appears without another sign-in.
5. Run `node scripts/pilot/access.mjs revoke UID`. The member screens should disappear. Refresh and try a protected link to verify that access stays closed.
6. Repeat with a one-minute grant to test expiry, or sign out and use a different synthetic UID to verify isolation.

Run `node --test scripts/pilot/access.test.mjs` for the command tests. See [testing](../../docs/testing.md) for the emulator and browser suites. The local Auth emulator alone cannot exercise asynchronous cleanup in deployed Functions.

# Pilot scorecard

Run `node --test scripts/pilot/scorecard.test.mjs` to check the two observation windows.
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
- Use firstCard24h / observed24h for first-card reach after completion and replies24h /
  observedReplies24h for replies after the first send. Wait for the full day in each case.
- Use reciprocal7d / maturePairs for conversations within a week of matching. Use
  accountsWithChat7d / matureAccounts and returned7d / matureAccounts for the signup week.
  A pending pair can already contribute to an account observed for seven days.
- Include cohort-level reports, blocks, unresolved reports and exits. A zero denominator means
  unavailable. Review unresolved safety incidents independently of the rates.
