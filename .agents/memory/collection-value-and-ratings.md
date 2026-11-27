---
name: Collection values and ratings
description: Owner decisions for community ratings, private collection details, and market estimates.
---

- Displayed collector ratings are AI-generated 1–5 scores for Design Appeal, Overall Assessment, Rarity & Limited Production, Interactive Features, Collector Value Potential, and Overall Rating. Keep member votes stored but do not present their averages as the rating.
- Owner-supplied collector-guide ratings take precedence over generated scores for only the explicitly supplied releases, including their shared design pages. Preserve fractional overall scores and leave unsupplied categories empty.
- Guide scores and condition values can differ between release years of one grouped design. Keep each supplied release entry intact rather than replacing older guide data with the newer release's figures.
- Owner-supplied condition value guides are accepted as attributed owner evidence, not independently researched sales. Preserve the full condition breakdown and do not invent a public source URL.
- AI scores may use available catalog photos and owner-supplied metadata. Treat missing information conservatively: do not infer limited production from age or destination; use neutral scores when evidence is absent. Collector Value Potential is not a dollar estimate.
- Research market estimates across all grouped catalog designs. Only display a value when it has reliable, design-specific evidence and a dated source; do not guess when evidence is unavailable.
- Purchase price, purchase location, and personal memories belong to the individual collector's private collection and must not be exposed in shared member views.
- The owner repeatedly requested purchase fields on the bucket's own detail page when opened from My Collection; a grid-only editor is not sufficient.

**Why:** the owner chose these six categories and later asked to replace community averages with ChatGPT-generated scores for every grouped design. Market prices vary by design and evidence quality.

**How to apply:** preserve existing member votes without displaying them as the primary score; label AI estimates clearly, disclose when a photo was unavailable, and keep each collector's purchase details private. Make every displayed market range traceable to a source and check date.

**Why owner-guide precedence:** The owner explicitly provided three verified guide entries to replace their AI scores, with partial categories for one and decimal overall ratings. These must not be rounded, filled with defaults, or attributed to the original AI generation.

**How to apply owner-guide precedence:** Bundle the authoritative owner entries for deployment; use existing market-value storage for dollar ranges and condition details. Keep the integer-only member-vote schema unchanged and preserve all unrelated ratings.

**Why undated preliminary estimates stay editorial:** The NightFlight guide provides owner-supplied condition ranges but no valuation date and explicitly says they are not verified completed sales. That information is useful context, but should not be presented as a dated current-market range.

**How to apply:** Preserve undated preliminary ranges in the bucket's guide with clear attribution and caveats. Only populate the structured current-value panel when the owner guide or resale evidence provides a usable valuation date; do not invent one from the date the file was shared.

**Why release-specific entries:** The owner supplied distinct 2023 and 2025 Gold Musical Rotating Tin scores and values while explicitly requiring the earlier entries to remain unchanged.

**How to apply release-specific entries:** A request for a particular release should return its supplied guide scores and values. The shared design's default must not erase the separate release-year evidence. Preserve fractional category scores as well as fractional overall ratings.

## Original retail prices

Original price means the retail/purchase price at release, not a member's paid amount or the current resale estimate. Preserve owner-supplied text verbatim, including currency symbols and “+ Tax”; unknown prices must not produce an empty detail row.

**Why:** The owner explicitly wants release prices loaded in separate batches without altering ratings, values, photos, or other catalog fields.

**How to apply:** Treat later price batches as price-only updates. Omitted IDs preserve their existing prices; do not infer prices from market values or member purchases. Retain release-specific differences within grouped designs.
