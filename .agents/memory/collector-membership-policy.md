---
name: Collector membership policy
description: Authentication must not bypass the owner's collector signup requirements.
---

Signing in alone does not satisfy collector membership requirements. Direct sign-in and social sign-in must still collect a name, phone number, and explicit Facebook-group confirmation before collection changes are allowed.

**Why:** The owner requires Facebook-group confirmation for signup, while the app cannot actually verify Facebook membership. Missing signup details must be collected, not fabricated or silently marked confirmed.

**How to apply:** Preserve a recoverable profile-completion path for authenticated people with no collector profile, including those without signup details saved on their current device. Keep privacy information accessible during onboarding and show failed saves explicitly.
