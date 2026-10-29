---
name: Marketplace payout policy
description: Owner-approved fee, delivery-release rules and safety constraints for Stripe Connect marketplace sales.
---

Member marketplace sale payments must go through the platform using Stripe Connect separate
charges and transfers. Sellers receive item plus shipping minus the applicable
platform fee, minus **2.99% of the entire buyer total plus $0.30 per transaction**.
Platform fees are **$1 per single Pin or Medallion**, **$5 per Pin set of any size
or Medallion set of exactly four**, and **$5 per Popcorn Bucket, Loungefly, Sipper,
or Ears item**. A Pin set contains at least two pins; do not treat multiple loose
items as one individual listing to evade per-item fees.
Round the percentage processing component to cents, then add the fixed amount.
Buyers pay only item price plus calculated shipping; do not add seller fees
to their checkout.

Confirmed delivery of a catalog popcorn bucket must automatically mark it owned
in the buyer's collection. Payment or shipment alone must not do so.

**Why:** The owner explicitly requested purchased marketplace buckets enter the
buyer's collection once shipping is confirmed delivered.

**How to apply:** Apply through both buyer receipt and owner delivery confirmation.
Preserve existing collection details and wishlists, group by canonical design,
and do not add non-catalog reseller merchandise. Ownership must not depend on
whether the subsequent Stripe seller payout succeeds.

Keep seller fee details in listing setup and sale/payout views, not the bucket
detail page's “Sell this bucket” entry section.

**Why:** The owner explicitly asked to remove seller pricing details from bucket
pages and show them when setting up the listing.

**How to apply:** Preserve the listing form's fee disclosure and itemized preview
while keeping the bucket-detail sale entry brief.

**Why:** The owner replaced the original percentage seller fee with flat item
fees plus seller-paid processing, then specified reduced single-Pin/Medallion
fees and confirmed that any Pin set qualifies but a Medallion set must contain
four. Platform-mediated sales, no personal bank custody, and delivery-confirmed
release remain required.

**How to apply:** No destination transfer at checkout and no time-based release.
Only the buyer's receipt confirmation or owner's tracking-based delivery
confirmation authorizes release. Keep order data if membership lapses.
Preserve the agreed amounts on historical paid orders; apply the new policy
to new orders rather than silently changing a completed payment's payout.

Shipping is calculated from the seller's ZIP, delivery ZIP and boxed package
profile. Use EasyPost when configured; missing credentials permit a clearly
labeled weight/distance estimate, not a claim of a live carrier rate.

**Why:** The owner wants checkout to remain usable without a shipping API key
and shipping proceeds included in the seller payout.

**How to apply:** Quotes and destination must agree before payment. A configured
provider failure must be reported, not silently disguised as a carrier quote.

Require manual platform payouts before live marketplace checkout; do not
silently change account-wide payout settings. Ordinary separate charges are
not protected escrow, and Stripe's country-specific holding limits still apply.

**Why:** An automatic platform payout can send seller-intended funds to the
owner's bank before delivery. Changing the global schedule also affects
membership revenue.

**How to apply:** Report missing Connect enablement or payout setup honestly.
Keep sandbox simulations distinct from real Stripe onboarding/transfers, and
do not claim full payment verification while external setup blocks it.

External marketplace discovery is out of scope: no eBay API feed or Facebook
Marketplace, Vinted or Nextdoor outbound-search section.

Sellers have five days to ship. An unshipped sale must be canceled and the buyer
refunded after that deadline. The seller remains liable for a cancellation fee
of $5 plus 2.99% plus $0.30.

**Why:** The owner explicitly requested this shipping deadline and seller-paid
cancellation charge. It is separate from category-specific completed-sale fees.

**How to apply:** Preserve the buyer's full refund; do not reduce it to collect
the seller's charge. Shipping-label creation alone is not shipment.

**Why:** On 2026-10-27 the owner canceled the previously requested “Around the Web”
feature and explicitly required keeping all other marketplace changes.

**How to apply:** Do not reintroduce the canceled feature without a new explicit
owner request. Preserve member listings, checkout and the other approved features.
