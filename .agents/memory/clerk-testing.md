---
name: Clerk browser test identities
description: Valid reserved email domains and cleanup limits for programmatic Clerk browser tests.
---

Use unique addresses on `example.com`, not `example.invalid`, for isolated Clerk browser tests with overridden login claims.

**Why:** Clerk rejected the reserved `.invalid` domain as an invalid address, while `example.com` worked with programmatic sign-in. No email delivery or UI verification should be needed.

**How to apply:** Seed only temporary collector profiles without assigning enrollment numbers; remove test listings, uploads, and profiles afterward. Clerk identity deletion may require additional verification even after local data cleanup; report that limitation instead of claiming complete identity cleanup.

Bind backend fixture profiles to the actual synthetic identity ID returned by the test sign-in helper; do not assume a requested custom user ID was honored.

**Why:** The helper can return a different generated identity even when passed explicit user-ID overrides. Seeding against the requested ID then leaves the actual signed-in identity without a profile.

**How to apply:** Verify the returned identity has no existing collector profile, seed only that synthetic identity, and clean its fixture rows afterward. This does not require changing the app's authentication.

Do not infer a test's target from `REPLIT_ENVIRONMENT` alone.

**Why:** This workspace reported `production` in that general environment label
while Clerk used test keys and the database matched the explicitly selected
development database. A tester initially stopped before creating its fixture.

**How to apply:** Independently verify the actual Clerk key classification and
database target before fixture writes; never change the environment label or
assume that a published URL makes workspace test keys production credentials.
