---
name: Release alert identity
description: The rule for distinguishing a new upcoming popcorn bucket design from a re-release before emailing members.
---

Only email members about an upcoming design when the imported record is genuinely new, not a re-release. Existing exact-name records and persisted grouped releases count as the same existing design and must not trigger another alert. Respect each member's release-email opt-out and require a usable sign-up email.

**Why:** the owner specifically requires new-release alerts to exclude re-releases; the catalog retains multiple park/date records for the same physical design.

**How to apply:** evaluate alerts after catalog design grouping is applied, compare against the pre-import catalog, and queue one delivery per opted-in member and canonical design. If a differently named re-release has not been grouped with its existing design, the catalog identity must be corrected before it can be reliably suppressed.
