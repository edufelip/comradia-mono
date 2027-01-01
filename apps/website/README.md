# Comradia Website

Static public landing page for Comradia: pure HTML, CSS and JS with no build step. Open
`index.html` in a browser, or serve the folder with any static file server.

## Design

The colors, type and shapes mirror the app's design system: `docs/design-system.md`. Change a
token in `apps/mobile/constants/design-system.ts` first, then in the `:root` block of
`styles.css`. Geist is self-hosted in `fonts/` (SIL OFL, license included), so the page makes no
third-party requests.

## Pilot invitations

Enrollment is **closed**. No endpoint is deployed here. The A/B example uses native HTML
disclosures. Choices stay on the page and are never submitted. Run `node --test index.test.mjs`
from this folder for the default state, configuration, validation and mocked requests.

Only after approval and an end-to-end check with synthetic data, configure `pilot` in
`pilot.mjs` with a same-origin HTTPS endpoint path, an approved privacy policy URL, a positive
integer retention period of up to 30 days, a `noticeVersion` matching `PILOT_NOTICE_VERSION` and a
monitored withdrawal email. Set `verified` to true last.
This flag records a human review. It cannot verify the service or authorize access. Set it back
to false to hide the form and close intake separately at the server.

The endpoint must accept a JSON POST without cookies or redirects. The `X-Pilot-Notice` and
`X-Pilot-Days` headers must match the server. Bump the version whenever a disclosure changes.
A stale client receives HTTP 409 and must reload before giving consent. If intake closes while
the form is open, HTTP 404 retires the form and tells the visitor enrollment is closed. The four fields are
`city` (municipality only, up to 100 characters), `email` (up to 254), `adult: true` and
`consent: true`. Validate on the server, reject unknown fields and do not log request bodies.
Deduplicate by email and return the same 2xx JSON `{"accepted":true}` for a persisted request
or a duplicate. A temporary failure, invalid response or 15-second timeout leaves the form available
for retry. Never include contact details in the response.

Before opening, verify persistence, safe retries, consent records, restricted access, withdrawal,
deletion and retention enforcement at the destination. Check the policy, mailbox and whole flow
on both phones. The static tests do not establish any of these.
