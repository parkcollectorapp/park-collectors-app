---
name: Catalog publishing policy
description: Owner-approved catalog authority and member-data boundaries when draft and production differ.
---

The owner explicitly requested a bundled, authoritative catalog that is reapplied to the running instance's database on startup, rather than relying on republishing to copy development rows.

**Why:** The draft's corrected photo references and the published catalog diverged even after republishing. A successful draft photo check did not establish that production had the same catalog data.

**How to apply:** Treat catalog corrections and the deployed authoritative snapshot as one change. Warn that edits to snapshot-managed catalog fields must also reach that snapshot or a later restart will restore the bundled values. Keep future owner-added designs; do not interpret snapshot absence as permission to delete them. Production schema additions still go through Publish, never startup DDL.

Member accounts and member-entered data are not part of catalog synchronization. Only an explicitly owner-authorized ID merge may remap their references; preserve original conflicting values and distinguish identical duplicate offers from distinct physical copies. Explicit owner-approved catalog exclusions may delete that excluded bucket's references, never other member data.

**Why:** The owner expressly required no member-data loss and no unrelated changes while making the Mickey Ghost merge apply in both environments.

**How to apply:** Use atomic, repeatable remaps with private backups. Do not replace production with the entire development database, seed accounts, or send historical release emails during catalog sync.

The owner excluded “Rogers: The Musical Commemorative” because it is a standard commemorative bucket, not a character-inspired premium bucket.

**Why:** The catalog's scope is premium character-inspired designs; the owner expressly requested removal of this standard bucket and its associated member selections/listings in both environments.

**How to apply:** Keep this exclusion explicit when preparing future catalog imports. Do not infer permission to remove other commemorative or anniversary designs without owner confirmation.
