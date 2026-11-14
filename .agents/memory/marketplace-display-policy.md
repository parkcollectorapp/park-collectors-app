---
name: Marketplace bucket grouping
description: One marketplace entry per catalog design, with separate seller offers underneath.
---

Show one marketplace entry for each bucket design, with its individual listings underneath. Preserve each listing's seller, photos, price, condition, management controls, and checkout.

**Why:** The owner explicitly requested that multiple listings of the same bucket not appear as duplicate bucket entries.

**How to apply:** Group using canonical catalog identity, never name alone; identically named historical designs can be distinct buckets. Do not merge actual listing or order records.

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
