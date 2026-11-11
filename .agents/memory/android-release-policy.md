---
name: Android release approach
description: Why Android packaging reuses the website, and why test bundles are not store-ready releases.
---

Prepare Android as a Trusted Web Activity first, preserving the existing web app rather than rebuilding its screens natively.

**Why:** The owner requested Android packaging of the existing collector app; keeping the website avoids an unnecessary UI rewrite and separate feature implementations.

**How to apply:** Treat packaging, website association, release signing, membership-billing compliance, and real-device verification as separate milestones. Do not present a debug-signed bundle as a Google Play release or claim website updates alone complete store preparation. Physical marketplace checkout and digital membership billing have different Play policy requirements.

Validate browser-helper component requirements in the **packaged manifest**, not just the source or build result.

**Why:** A signed bundle passed lint and bundle validation but crashed on a real phone because the browser helper dynamically referenced an undeclared component. The owner confirmed that correcting the registration restored startup. Class presence alone does not establish Android component registration.

**How to apply:** Keep startup component contract checks alongside packaging checks, and distinguish those checks from an actual device launch. Never claim a runtime crash is resolved on-device based only on a successful rebuild.

Do not treat a separate Google account as verified Google Play reviewer access
merely because its owner can sign in.

**Why:** The owner tried the existing Google sign-in alternative for a dedicated
review account and received a phone approval challenge. This does not meet
unattended, reusable reviewer-access requirements.

**How to apply:** Check current Play review-access rules and test a fresh sign-in
without an existing Google session before calling reviewer credentials ready.
Do not promise that approving a challenge once or disabling two-step verification
will prevent Google's unfamiliar-device checks. A Replit subscription upgrade is
not itself a Google Play publishing requirement; distinguish managed-auth
dashboard access from actually working reviewer credentials.
Do not conclude that restricted dashboard access makes every alternative
impossible: check documented SDK-supported custom sign-in flows before
recommending an upgrade. Any reviewer-specific credential flow must remain
limited to a designated non-owner account and be verified end to end.

The owner approved pursuing a dedicated reviewer sign-in instead of requiring
a paid dashboard upgrade solely to expose password settings.

**Why:** Google-account access requested phone approval, and the owner requested
an alternative while preserving the existing app.

**How to apply:** Keep regular member authentication unchanged. Treat reviewer
access as unverified until the actual designated account works in a fresh
browser against the published app; local fixtures alone are insufficient.

The owner confirmed that the published reviewer link with the separate review
password signed in without a code, including after signing out and signing in
again. Regular sign-in still requested a code.

**Why:** This confirms the dedicated access approach without changing security
for ordinary members.

**How to apply:** Google Play access instructions must explicitly use the
reviewer link and separate review password, not regular Google sign-in.
Keep those credentials available for future Google reviews; after changing
them, update Play Console and repeat the fresh-browser sign-in checks.

Assess Google Play financial-feature declarations against the payment methods
actually offered, including the live Stripe configuration, not just explicit
method names in application code.

**Why:** Dashboard-controlled checkout can expose buy-now-pay-later options
without naming them in a checkout request. Ordinary merchandise checkout alone
does not establish that the app offers a digital-wallet service, but financing
options need a separate declaration assessment.

**How to apply:** Distinguish Financial features from Data safety. Inspect the
applicable live payment configuration before recommending that no financial
features are offered. Obtain owner approval before removing payment options,
and prefer app-specific restrictions over changing account-wide Stripe settings.
Do not promise that a declaration change alone guarantees Play approval.
