---
name: Android release approach
description: Why Android packaging reuses the website, and why test bundles are not store-ready releases.
---

Prepare Android as a Trusted Web Activity first, preserving the existing web app rather than rebuilding its screens natively.

**Why:** The owner requested Android packaging of the existing collector app; keeping the website avoids an unnecessary UI rewrite and separate feature implementations.

**How to apply:** Treat packaging, website association, release signing, membership-billing compliance, and real-device verification as separate milestones. Do not present a debug-signed bundle as a Google Play release or claim website updates alone complete store preparation. Physical marketplace checkout and digital membership billing have different Play policy requirements.
