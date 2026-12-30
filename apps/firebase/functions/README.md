# Firebase Functions

This Node 22 codebase sends generic match, message and report notifications through FCM and
cleans up deleted accounts, matches and uploaded portraits. Firestore and Auth handlers run in
`southamerica-east1`, matching Firestore. The Storage finalize handler runs in `us-east1`, the
default bucket region. The notification backend reads up to the 20 most recently updated device
registrations per account and chunks FCM requests at the Admin SDK limit of 500 tokens.

## Local build and tests

Install this codebase's own Yarn lockfile and build it with:

```sh
cd apps/firebase/functions
yarn install --frozen-lockfile
yarn build
```

The integration tests use the real Firebase Admin Firestore adapter against the local
Firestore emulator. The FCM boundary is captured by a test sender, so no external push is
sent. From `apps/firebase`, run `yarn test`; it starts the Firestore emulator, runs the rules
tests, and then runs these Functions tests. To run only the Functions tests, keep the
Firestore emulator running on `127.0.0.1:8089` and use:

```sh
cd apps/firebase/functions
FIRESTORE_EMULATOR_HOST=127.0.0.1:8089 yarn test
```

The integration test refuses to run unless `FIRESTORE_EMULATOR_HOST` points to loopback.

## Delivery behavior

Before sending, each notification handler creates a marker keyed by a SHA-256 digest of the
event type, CloudEvent id, and recipient uid. Dispatch and report-alert markers expire after
seven days using the `notificationDispatches.expireAt` Firestore TTL override. Notification
triggers ignore events older than six days so an expired marker cannot allow a stale retry to
send again. The marker is claimed before token lookup and the external FCM request, so a later
failure can lose the notification when a trigger retry sees the existing marker. This is an
intentional at-most-once tradeoff to avoid duplicate pushes. After the claim, the function reads
registrations once per recipient and groups them by locale. It checks blocks, account/profile
existence and match membership immediately before the recipient's first FCM call. Invalid FCM
registrations are removed. A revocation after the registration read or a safety change after the
final database check can still race the FCM call.

## Deploying

`firebase deploy --project dev --only functions` builds on Google's servers with Node 22. The
`resolutions` entry pins `@firebase/database-compat` to 2.1.7 because 2.1.8 requires Node 24
and fails that install. Drop the pin when the runtime moves to Node 24. If a first deploy fails
half-way, Firebase can leave HTTPS-typed shells that block the retry: delete them with
`firebase functions:delete <name> --region southamerica-east1` and deploy again. The
`gcf-artifacts` image repository deletes images older than a day and keeps the newest two.

## Deleted-match message cleanup

`cleanupOnMatchDeleted` removes orphaned messages after a match parent is deleted (including
account removal). Each transaction reads the parent and deletes at most 100 messages only
if the parent is still absent. A concurrent recreation changes that read and causes a retry;
a recreated parent wins, so cleanup never deletes its parent or active conversation. This
conservative behavior also leaves earlier messages alone if the same match ID is recreated.

Each attempt handles at most 20 pages, then throws so the retry continues from remaining
messages. Committed pages need no cursor or delivery ledger: duplicate and partial-failure
retries are safe. Canonical deleted-event membership is required. Client message rules stay
sender-only; the Admin cleanup does not broaden client permissions.

This export needs a separately reviewed dev deployment. It does not backfill deletions that
happened before the trigger was installed. Historical live orphan removal requires a bounded,
reviewed maintenance action; no live backfill was performed by this implementation.

## Deleted-account cleanup

The Firebase Auth `onDelete` trigger saves the user's swipe and block ids before recursively
deleting `users/{uid}`. It removes `profiles/{uid}`, received likes, the user's outgoing likes
and mirrored blocks, every match containing the uid, and every object under `photos/{uid}/`.
The match delete trigger cleans up its messages. Firestore collection reads and deletes are
paged at 300 documents; Storage object listing is paged as well. Deletes tolerate missing
documents and objects, so the trigger is safe after client-side cleanup and retries after
partial failures. No historical Auth deletions are backfilled.

## Portrait upload limits

The Storage `onObjectFinalized` handler validates `image/jpeg` and, when a ranged read is
available, checks the JPEG signature from the first three bytes. It then lists the user's photo
folder and removes oldest objects until at most three remain, preserving the path currently
referenced by `profiles/{uid}.photoPath`. Missing objects are tolerated on delete. The trigger
has no minimum instances; no scheduled cleanup or external image service is used.

## Closed pilot intake

`requestPilotInvite` accepts POST only. It has no read, login, messaging or invitation operation.
It stays closed unless all four server settings below are valid. The website also defaults to closed.

| Setting | Meaning |
| --- | --- |
| `PILOT_OPEN` | Only the literal `true` opens the route |
| `PILOT_ORIGIN` | Exact HTTPS website origin, without a trailing slash |
| `PILOT_RETENTION_DAYS` | Approved whole number from 1 to 30, matching the website |
| `PILOT_NOTICE_VERSION` | Version of the consent notice shown at enrollment |

The site needs a same-origin HTTPS route proxying the POST to this function without a redirect.
No public route is configured by this change. See the [website contract](../../website/README.md).
An origin check limits browser submissions. It does not authenticate people or stop automated
submissions. Before opening, verify rate limits at the public edge, restricted operator IAM,
the withdrawal inbox, retention and the published notice. Keep requests separate from confirmed
participants. A request only records self-reported age and consent. Verify control of the email
address before sending an invitation. Do not count raw requests as confirmed adults.

The Admin SDK creates a private `pilotRequests` record once per normalized email.
Client reads and writes remain denied. Retries never update an active request.
A new submission after expiry replaces the expired record atomically, even during TTL cleanup.
For an approved withdrawal, verify the requester, look up the contact in the restricted console,
and remove the record under the approved process. Exclude expired requests from outreach,
including while TTL cleanup is pending. Validate the TTL policy on `expireAt` and actual
removal before promising a deletion deadline. To close intake, disable the server setting
and the website flag. No personal data belongs in logs or analytics.

Run `yarn test` from `apps/firebase` after installing both lockfiles. The integration test
uses the website request helper, a loopback HTTP listener and the Firestore emulator.
