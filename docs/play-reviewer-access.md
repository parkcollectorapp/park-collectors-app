# Google Play reviewer access

## Purpose and limits

`/review-sign-in` is a separate credential form for **one designated ordinary
review account**. It uses Clerk's supported single-use sign-in tickets to create
a normal member session. It does not change dashboard password settings, replace
member sign-in, make a paid dashboard available, or grant owner permissions.

The account must be dedicated to review: do not use a personal or owner account.
Only use fictional review-account profile details and content. Ordinary members'
existing permissions and privacy rules still apply to the reviewer.

## Configuration

Use the project's secure Secrets form. Never put credentials in this document,
source files, chat, browser configuration, or build-time `VITE_*` variables.

| Secret | Required value |
| --- | --- |
| `PLAY_REVIEW_EMAIL` | Email of the dedicated account already registered in the target Clerk environment |
| `PLAY_REVIEW_PASSWORD` | A new, unique review-only password of 20–128 characters, with at least eight distinct characters; not the Google account password |

Both are server-only. Missing/invalid configuration disables the endpoint.
Secret changes require restarting development; production changes require
publishing with the appropriate environment values.

Development and production Clerk users are separate. An account created in the
published app is not automatically available in Preview. Do not copy production
Clerk keys into development. Use an isolated, ordinary development review fixture
to test Preview; prepare the actual review account separately in production.

Before review access can work, the designated account must have:

- Exactly one matching Clerk identity with a verified email.
- No owner email on any linked email address, and no banned/locked status.
- No Clerk account-level MFA enrollment. Google phone approval is a different
  upstream Google sign-in challenge; this route does not contact Google.
- Its own completed collector profile with the same email and Facebook-group
  confirmation made through the normal onboarding flow.
- Acceptance of the current member terms through the normal app flow.

The endpoint does not create accounts, seed real profiles, verify emails,
confirm group membership, accept terms, grant roles, or waive membership gates.
If account setup is incomplete, complete it normally before providing access
to Google.

## Security behavior

- `POST /api/review-access/session` accepts `{email,password}` only; a client
  cannot select the Clerk user ID.
- Matching credentials are checked with scrypt and constant-time comparisons.
- The server resolves only its configured email and checks account readiness.
- Any configured owner email, owner-linked identity, or owner profile is refused.
- Cross-site browser requests and replacement of an existing signed-in session
  are refused.
- PostgreSQL counters limit all submissions to 100 per 15 minutes globally
  and 20 per 15 minutes per server-observed network. Proxies can conservatively
  share the network bucket; untrusted `X-Forwarded-For` cannot evade it.
- Limit failures remain counted, reset after their window, and obsolete counters
  are pruned after 24 hours. Counters contain no raw IPs, emails, or credentials.
- Concurrency is bounded per API process. Limit/database/provider failure is
  fail-closed; there is no in-memory-only rate-limit fallback.
- Successful requests return a single-use Clerk ticket with a 60-second lifetime
  and `Cache-Control: private, no-store`. The frontend redeems it immediately
  using `signIn.ticket`, finalizes the session, checks the expected identity,
  rejects unfinished Clerk account tasks, and navigates to the fixed app home.
- No credentials or tickets are placed in URLs, web storage, source, or logs.
  The form clears its password and resets its non-retrying, zero-retention
  mutation after each attempt.

Changing the review password stops future use of the old password, but does not
revoke already-created Clerk sessions. An already-issued ticket can remain
usable for at most 60 seconds. If credentials are compromised, rotate them,
revoke the review account's active sessions through an authorized supported
mechanism, and update the credentials supplied to Google.

## Verification and publishing

The initial implementation has backend integration tests against temporary
database tables and frontend tests with mocked Clerk. Those tests do **not**
establish that the managed production tenant accepts the ticket flow.
An initial development-tenant capability probe reached the ticket API and
received `404 resource_not_found` for a deliberately nonexistent identity.
No real-user token was minted; this is not a successful sign-in test.

Development browser verification on 2026-11-10 subsequently used an isolated
synthetic Clerk account and temporary workflow-only configuration:

- A real backend ticket and Clerk ticket/finalize opened the ordinary collector
  home without Google sign-in, an OTP, or phone approval.
- The member API confirmed the fixture identity with `isAdmin: false`, and
  reload preserved the session. Sign-out returned to the public landing page.
- A wrong password exposed an existing global mutation handler that redirected
  all 401 errors to normal sign-in. The reviewer form now overrides that handler;
  a regression test with the real generated hook and React Query confirms that
  the error stays local and the password clears. All seven frontend tests and
  nine backend tests passed.
- Repeated automated browser sign-in and post-fix browser error handling were not verified:
  browser automation hit deadlines, including one while filling the form before
  submission. These timeouts are not evidence that the app crashed or that
  repeated sign-in failed.
- Both synthetic identities and their profile, terms, and activity fixtures were
  removed; fixture tabs were closed first. Workflow overrides and temporary
  files were removed. Persistent review secrets and real accounts were untouched.

After publishing, the live endpoint accepted the configured review credentials
and issued a 60-second ticket. The owner then confirmed that the actual
published review account signed in without a code, signed out, and signed in
again successfully with the same review credentials. This production repeat
check was owner-performed, not an automated browser test. Ordinary sign-in still
requested a code, as expected; Play instructions must use the dedicated route.

The configured review email has no identity in Preview, which remains separate
from production. Do not recreate or alter the real account to make Preview
match, and do not claim the remaining automated browser error checks passed.

Before marking reviewer access ready:

1. Configure the secrets and a ready dedicated account in development.
2. Test the actual form in a fresh signed-out browser with the real backend and
   real Clerk. Do not use programmatic authentication/claim overrides to bypass
   the flow being tested.
3. Confirm login reaches the member home without a phone prompt, OTP, owner
   permissions, or incomplete onboarding; reload, sign out, and sign in again.
4. Publish using the project's existing deployment process, including the
   additive `reviewer_login_limits` table and server-only secrets.
5. Repeat the fresh-browser check against the published account and site.
6. Only then save the reusable credentials and instructions in Play Console.

Reviewer production access and repeatability are now owner-confirmed. Save the
dedicated credentials and instructions in Play Console, and complete any other
outstanding store requirements before submitting.
Do not promise Google approval or a subscription-price outcome based on mocked
tests or a working development session alone.

## Play Console instructions after verification

Use the verified production origin from deployment metadata and append
`/review-sign-in`. Do not use the Preview URL.

Suggested **App access** instructions (supply actual credentials in Play Console,
not in this file):

> Open the app, tap Sign in, then choose “Use the review account sign-in.”
> Alternatively, open the supplied review sign-in URL on the same app site.
> Enter the supplied reviewer email and separate review password. Do not choose
> Continue with Google. This opens a preconfigured ordinary member account;
> no verification code or phone approval is required.

Keep supplied access reusable, available regardless of reviewer location, and
up to date for future review. Do not disable it immediately after approval.

References:
- https://clerk.com/docs/reference/backend/sign-in-tokens/create-sign-in-token
- https://clerk.com/docs/custom-flows/embedded-email-links
- https://support.google.com/googleplay/android-developer/answer/15748846
