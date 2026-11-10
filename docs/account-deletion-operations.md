# Account deletion requests

This feature is a **request and manual-fulfillment workflow**, not an automated
account erasure tool. Submitting a request, opening a review, or saving a status
does not delete profiles, authentication identities, uploads, orders, or payments.

## Owner responsibilities

Check **Owner dashboard → Account deletion queue** regularly. There is no new
automatic email sender or background deletion job in this feature. Owners must
contact requesters and perform fulfillment. The public page states a target of
completion within 30 days after identity verification, subject to unresolved
orders or legal obligations. Applicable legal deadlines still apply.

1. Open a request and identify its source.
   - Signed-in requests carry a server-derived member identity.
   - Public requests are unverified claims. An email typed in a form is not proof
     of account ownership and must never authorize deletion.
2. Move it to **Verifying identity** and contact the requester.
   - Verify the actual account, using its established identity/contact methods.
   - Do not identify an account solely by the request's contact email or display
     name. Do not ask for passwords, card numbers, or ID photographs in this form.
   - If a request cannot be matched/verified, use **Unable to verify** and explain
     how the person can establish ownership. Do not disclose another member's data.
3. Review open marketplace orders, refunds, payouts, disputes, and any required
   financial, tax, fraud-prevention, or legal retention.
   - Resolve the appropriate obligations without using deletion to bypass them.
   - Explain any delay, retained categories, reasons, and retention periods to
     the verified requester. Retain only what is necessary.
4. Carry out the verified deletion through approved administrative procedures.
   - Cover the app's profile and linked personal data, all-category collections
     and wishlists, personal uploads, notes/memories, usage data, and applicable
     messaging data.
   - Handle the authentication account and sessions as well as app database rows.
   - Include stored file bytes, notification subscriptions, and applicable
     processor data; removing only an authentication identity is insufficient.
   - Do not delete shared catalog records or other members' data.
   - Do not issue refunds, cancel sales, or erase financial evidence merely
     because a request was received.
   - This document is not a database deletion script. If no safe fulfillment
     procedure exists for an account's data, obtain one before marking complete.
5. Record **manual completion** only after fulfillment:
   - Confirm ownership verification.
   - Describe actual completed steps and any justified retention in the note.
   - Tick the manual-fulfillment confirmation.
   - Save. A completed record is read-only in this workflow.
6. Send the verified requester the outcome through an established contact channel.
   Requests made while signed in also expose the review response in Account.
7. Keep minimal request/audit evidence only as long as needed for fulfillment,
   compliance, and documenting the response. Review and remove unnecessary
   request contact details/free text under the applicable retention policy.
   This feature does not implement automatic audit-record expiration.

## Access and safety

- `/delete-account` is public, including after app uninstall, and bypasses
  member-profile and terms gates.
- Public requests do not reveal whether a matching account exists.
- `/api/account-deletion/mine` returns only the signed-in identity's requests.
- Queue and review endpoints require the existing server-side owner check.
- Duplicate active requests are deduplicated. Persistent daily queue limits
  protect the anonymous service across application instances.
- Reviews use optimistic concurrency; refresh after a conflicting edit.
- Request notes and contact details are not included in new application logs.
- No changes are made to Stripe, EasyPost, Clerk, or member data by submitting
  or reviewing a request.

## Publishing and Google Play

The new table is declared in the application database schema and applied to
development. Use the normal Publish schema-diff flow for managed production;
do not run startup DDL or copy development data over production.

After publishing, verify the public page and submission behavior on the live
domain. The intended Google Play deletion resource is:

`https://buckets.herewegovacations.com/delete-account`

Do not declare it live or enter it as a tested deletion resource until the web
update has been published and checked. The Android TWA loads the published site;
this web-only feature does not require a new AAB.

Google's policy permits a web deletion-request resource and an in-app link to
it, but a request page alone does not fulfill actual requests. Owners must
operate the process above. This feature is not a complete privacy-policy,
Data safety, retention, or Google Play compliance audit.
