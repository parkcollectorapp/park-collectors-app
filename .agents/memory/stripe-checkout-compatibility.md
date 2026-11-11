---
name: Stripe Checkout compatibility
description: Hosted Checkout payment-method policy and SDK/API compatibility pitfalls.
---

Use Stripe-hosted Checkout and Dashboard-controlled dynamic payment methods for
membership and marketplace payments, including eligible Apple Pay, Google Pay,
and US/USD Cash App Pay. Do not replace this with a card-only whitelist.

**Why:** The owner requested these wallets in both flows, with activation
controlled in Stripe rather than a separate wallet integration.

**How to apply:** Account settings and customer/device eligibility determine
which methods appear. Hosted Checkout does not require an Apple Pay domain file
on this app's custom domain. Do not claim wallet transactions were tested based
only on session creation or enabled Dashboard preferences.

Do not offer buy-now-pay-later payment plans in this app's marketplace or
membership checkout. Preserve ordinary cards and eligible wallets.

**Why:** On 2026-11-10, the owner chose to remove payment plans while addressing
a Google Play financial-feature/account-type rejection. This supersedes the
earlier approval of financing for one-time marketplace purchases.

**How to apply:** Explicitly exclude BNPL providers on both checkout flows,
without changing account-wide Stripe settings. Check previously open app
checkout sessions when applying a new policy.
Do not claim a provider is active just because the integration permits it:
Stripe account eligibility and Dashboard activation still control availability.

Type checking and mocks are not enough to verify Stripe API compatibility.

**Why:** The installed SDK accepted the old `hosted` UI-mode literal, while the
actual Stripe API rejected it and required `hosted_page`.

**How to apply:** When changing Checkout request options, confirm them with
isolated test-mode API sessions, then expire unused sessions. Never charge real
members or change their profiles merely to verify payment-method configuration.

Verify Connect account creation against the actual configured app client, not
just the attached Replit Stripe connector.

**Why:** The connector's production account differed from the account mirrored
in the app's production database. A test-mode Express creation request through
the app client rejected Accounts v1 and instructed using Accounts v2; an older
failure had instead said Connect was not enabled.

**How to apply:** Recheck the current API response before diagnosing onboarding.
Do not infer working Connect from successful platform retrieval, or infer
production runtime credentials solely from the workspace client or connector.
