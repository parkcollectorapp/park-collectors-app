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

The first 50 collector profiles, ordered by profile creation (not Clerk sign-up), are founding members with free lifetime access and a visible badge. Later profiles require a $4.99/month membership. The owner must never be paywalled.

**Why:** The owner explicitly chose a first-50-free-forever membership model. Completing the existing Facebook confirmation is still required before enrollment.

**How to apply:** Keep founding eligibility permanent across edits and restarts; never let concurrent sign-ups allocate more than 50 founding places. Pause access, not member data, when a paid subscription lapses. Release alerts are restricted to founding/active members who remain opted in. Missing payment configuration must leave founding access working and show “subscriptions opening shortly” to later members. Use the owner's environment-secret Stripe configuration rather than silently switching credential sources.

Verify payment activation from authoritative subscription state, not merely a signed checkout-completed event.

**Why:** Real Stripe test-mode verification showed that the synchronization SDK accepts a checkout-completed event without synchronizing its subscription; a subscription-created event then grants access. A signed checkout event alone is not proof that access activated.

**How to apply:** Test checkout and subscription lifecycle events separately and confirm the protected API response after each. Keep simulated later events in a later timestamp interval: SDK refetches use millisecond timestamps, whereas Stripe events use whole seconds, so same-second synthetic cancellation can be discarded as older.
