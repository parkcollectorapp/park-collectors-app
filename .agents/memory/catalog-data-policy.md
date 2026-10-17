---
name: Catalog data policy
description: The source-of-truth rule for Disney popcorn bucket catalog records.
---

Only import exact bucket records supplied by the user. Do not invent bucket names, alter names, or fabricate catalog data.

**Why:** The user explicitly repeated this requirement while supplying the real catalog in batches.

**How to apply:** Keep the catalog empty until real records are imported; preserve supplied values exactly.
