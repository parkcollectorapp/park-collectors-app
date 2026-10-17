---
name: Catalog data policy
description: The source-of-truth rule for Disney popcorn bucket catalog records.
---

Only import exact bucket records supplied by the user. Do not invent bucket names, alter names without explicit owner corrections, or fabricate catalog data.

**Why:** The user explicitly repeated this requirement while supplying the real catalog in batches.

**How to apply:** Import only real records supplied by the user; preserve supplied values exactly unless the owner explicitly corrects them.

## Shared designs across park releases

The user states: “the 2014 Mickey as the Hatbox Ghost and the Haunted Mansion Hatbox Ghost Mickey are the same bucket released at both parks.”

The owner subsequently specified that both park entries must be named “Haunted Mansion Hatbox Ghost Mickey.”

**Why:** The owner identified the same bucket design across both park releases and explicitly supplied the common name.

**How to apply:** Use “Haunted Mansion Hatbox Ghost Mickey” for both entries, share their photo, and preserve the separate park-release details. Owner corrections take precedence over original import names.
