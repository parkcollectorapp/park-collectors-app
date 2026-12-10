---
name: iPhone app onboarding
description: Account and consent boundaries for the native collector app.
---

The native iPhone app may use existing Clerk accounts for member sign-in and member-gated browsing. Keep new account registration and collector profile completion on the existing website until the native flow preserves the required member type, Facebook-group confirmation, and versioned terms acceptance.

**Why:** The web registration flow is the current source of truth for collector profile and legal consent. A partial native flow could create accounts without the existing safeguards.

**How to apply:** Before adding in-app registration, port the complete profile and consent flow. Before App Store submission, also provide compliant account deletion, confirm supported sign-in methods, and complete the remaining native collector features.
