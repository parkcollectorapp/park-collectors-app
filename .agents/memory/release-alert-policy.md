---
name: Release alert identity
description: The rule for distinguishing a new upcoming popcorn bucket design from a re-release before emailing members.
---

Only email members about an upcoming design when the owner explicitly confirms that it is a genuinely new physical design, not a re-release. Importing alone must not authorize emails; confirmations start unchecked. Existing exact-name records and persisted grouped releases count as the same existing design and must not trigger another alert, even when selected. Respect each member's release-email opt-out and require a usable sign-up email.

**Why:** the owner specifically requires new-release alerts to exclude re-releases; names cannot reliably distinguish a renamed re-release from a new physical design. A missed announcement is safer than automatically emailing an unreviewed re-release.

**How to apply:** require a deliberate owner decision separate from uploaded catalog data, then evaluate existing-name/group safeguards. Preserve the reviewed group identity so later regrouping invalidates the email authorization. Legacy queued deliveries without confirmation must not send. Never guess identity with fuzzy name matching or alter the catalog to justify an email.
