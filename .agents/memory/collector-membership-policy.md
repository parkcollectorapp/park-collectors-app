---

## Collection transfers are narrower than identity merges

When moving an owner's collection between sign-ins, preserve credentials,
membership standing, privacy choices and financial history unless the owner
explicitly authorizes changing those separately. Bound an approved transfer to
the source collection at approval time; do not continually reconcile accounts.

**Why:** A repeated startup transfer could otherwise undo later collection edits,
and deleting a sign-in or payout history is not necessary to move ownership.

**How to apply:** Transfer ownership atomically, deduplicate overlaps, preserve
conflicting purchase details and memories, and verify against the live database
after publishing rather than calling a draft-only test a completed live transfer.
name: Collector membership policy
description: Authentication must not bypass the owner's collector signup requirements.
---

Signing in alone does not satisfy collector membership requirements. Direct sign-in and social sign-in must still collect a name, phone number, and explicit Facebook-group confirmation before collection changes are allowed.

**Why:** The owner requires Facebook-group confirmation for signup, while the app cannot actually verify Facebook membership. Missing signup details must be collected, not fabricated or silently marked confirmed.

**How to apply:** Preserve a recoverable profile-completion path for authenticated people with no collector profile, including those without signup details saved on their current device. Keep privacy information accessible during onboarding and show failed saves explicitly.

The first 50 numbered collector profiles receive a free first year, then require a $4.99/month subscription like later members. Use each member's original profile-creation date, not the date of the policy change. Do not advertise lifetime access or founding status as the general offer. The existing owner-access exception remains.

**Why:** On 2026-10-27 the owner explicitly replaced the former first-50-free-forever offer with a first-50-free-year offer. Existing members must not receive a restarted year or lose their existing enrollment order. Completing Facebook confirmation is still required before enrollment.

**How to apply:** Preserve assigned member numbers and the enrollment high-water mark, even after deletions. Free access lasts 12 calendar months from original enrollment, then protected access and alerts require active paid membership; retain all member data when access pauses. Missing payment configuration must leave unexpired free-year access working and show “subscriptions opening shortly” to members who need a subscription. Use the owner's environment-secret Stripe configuration rather than silently switching credential sources.

The owner may explicitly grant lifetime free membership to individual accounts. Such exceptions do not expire, do not require a subscription, and do not grant owner/admin permissions.

**Why:** On 2026-10-27 the owner approved two individual lifetime exemptions without changing the public first-50-free-year offer.

**How to apply:** Preserve narrowly scoped approved exemptions across publishing and billing changes. Never infer lifetime entitlement from a display name or extend it to all early members; leave enrollment order, original dates, collection data, and ordinary subscription rules unchanged.

Do not show free-year membership badges beside sellers' names on marketplace listings or beside the signed-in member's name in the shared header.

**Why:** The owner explicitly said other marketplace users do not need to see a seller's free-year status and separately requested removing it next to their header username.

**How to apply:** Keep listing seller identities and shared header identities free of that badge without changing membership entitlements or the member's own account status display.

Verify payment activation from authoritative subscription state, not merely a signed checkout-completed event.

**Why:** Real Stripe test-mode verification showed that the synchronization SDK accepts a checkout-completed event without synchronizing its subscription; a subscription-created event then grants access. A signed checkout event alone is not proof that access activated.

**How to apply:** Test checkout and subscription lifecycle events separately and confirm the protected API response after each. Keep simulated later events in a later timestamp interval: SDK refetches use millisecond timestamps, whereas Stripe events use whole seconds, so same-second synthetic cancellation can be discarded as older.
