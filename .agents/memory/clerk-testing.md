---
name: Clerk browser test identities
description: Valid reserved email domains and cleanup limits for programmatic Clerk browser tests.
---

Use unique addresses on `example.com`, not `example.invalid`, for isolated Clerk browser tests with overridden login claims.

**Why:** Clerk rejected the reserved `.invalid` domain as an invalid address, while `example.com` worked with programmatic sign-in. No email delivery or UI verification should be needed.

**How to apply:** Seed only temporary collector profiles without assigning enrollment numbers; remove test listings, uploads, and profiles afterward. Clerk identity deletion may require additional verification even after local data cleanup; report that limitation instead of claiming complete identity cleanup.
