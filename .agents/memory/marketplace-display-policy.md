---
name: Marketplace bucket grouping
description: One marketplace entry per catalog design, with separate seller offers underneath.
---

Show one marketplace entry for each design, with its individual listings underneath. Public marketplace cards should visually show the listing photos, price, and ship-from ZIP as the location; keep checkout and offer controls available.

**Why:** The owner explicitly requested that multiple listings of the same bucket not appear as duplicate bucket entries.

**How to apply:** Group using canonical catalog identity, never name alone; identically named historical designs can be distinct buckets. Do not merge actual listing or order records.

The owner approved exposing sellers’ full ship-from ZIP codes on public marketplace listings. Hide seller names, item condition, notes, and other descriptive details from those public cards, while preserving essential purchase, offer, share, save, and view-count controls.

**Why:** The owner asked that Marketplace show listing photos, price, and ship-from ZIP for location, and explicitly chose full public ZIP display after being told it reveals the seller’s area.

**How to apply:** Expose ZIP only for active, approved listings in public marketplace responses. Keep private, pending, removed, and historical listing ZIPs restricted to the seller; do not expose contact details or full street addresses.

Keep the marketplace cards minimal, but give each listing a clear route to full details. The detail page shows the seller-entered title, photos, category, condition, safe notes, seller, price, available quantity, shipping guidance, park when present, and ship-from ZIP. Sanitize public seller-written text for contact details and links.

**Why:** The owner asked that marketplace listings show their title and all their information after a collector opens the listing, without adding descriptive details to the browse cards, and confirmed that tapping the listing photo opens the full details.

**How to apply:** Keep browse cards limited to photos, price, and ZIP plus engagement and navigation controls. Make the listing photo and full-listing link open the listing-ID detail route; show detail fields only for active, approved listings and never expose seller contact information.

Every new or edited marketplace listing requires owner approval before other
members can see or buy it, across all product categories and sale/trade types.
Existing unsold listings also require review; purchases already in progress
must retain their fulfillment and payout flow.

**Why:** The owner requested approval before marketplace listings go live.
Editing an approved listing must not bypass that review.

**How to apply:** Keep pending and rejected listings private to their seller and
the approved owners. Show sellers review feedback and a resubmission path.
Only approved, available listings contribute to marketplace counts. Approval
must apply to the exact version reviewed, not newer seller edits.

Marketplace listings created after the seller-photo rule began require at least
one photo uploaded by the seller. Catalog details may identify the design, but
catalog pictures cannot be used as photos of a newly listed actual item.
Listings already created before the rule began are grandfathered: their existing
catalog-photo visibility and checkout remain available.

**Why:** The owner requires seller-supplied photos for new listings, then asked
to remove that requirement for listings that existed before the rule.

**How to apply:** Enforce seller photos for new listings in the form, API,
public listing query, and checkout validation. Preserve the pre-rule listing
exception without changing listing or order records; do not use catalog images
for post-rule listings.

Catalog entries and New Releases should offer “Buy now” when a matching
marketplace item is available, across all six collectible categories.

**Why:** The owner explicitly requested a purchase link on these browsing
surfaces so collectors do not have to search the marketplace separately.

**How to apply:** Match catalog identity, not display names. Show only approved,
active, in-stock sale offers from other sellers; never link private review
records or trade-only offers as purchases. Open the existing marketplace listing
first, preserving normal price, shipping, and checkout confirmation.
