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

Same-seller purchases of at least three purchased units in one checkout receive
20% off the seller's total platform fees. Processing remains 2.99% of the full
buyer total plus $0.30 once per transaction. Buyer item prices are not discounted.
A set counts as one unit for this threshold, not as its component pieces.
Multiple units of one eligible listing can qualify; opted-out listings are
purchased separately, one unit per checkout.

**Why:** The owner requested bundle savings and explicitly chose the seller-fee
discount rather than a buyer-price discount, then requested multi-quantity stock
and per-listing eligibility controls.

**How to apply:** Apply the discount only within one same-seller checkout, never
across separate orders or sellers. Snapshot the discount and item prices so
later fee or listing edits do not alter an existing order.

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

**How to apply:** No destination transfer at checkout. Buyer acceptance releases
funds immediately. If the buyer does not accept within 24 hours after delivery is
recorded in the app, automatically release the verified seller payout. Never treat
a carrier scan alone as delivery confirmation. A buyer-reported delivery issue
blocks automatic release, even after the issue is resolved; manual review remains
necessary. Keep order data if membership lapses. Preserve agreed amounts on
historical paid orders; do not silently change their payout.

**Why:** On 2026-12-14 the owner approved a 24-hour no-response timeout for all
marketplace orders, including already-delivered orders, so sellers are not left
waiting indefinitely. Buyer-reported delivery issues must still block transfers.

**How to apply:** Start the timeout only when the app records delivery, not from a
carrier scan. Run payout checks at least every 15 minutes, recheck payment and
order state under the order lock, and retry provider failures. Keep refunds,
buyer issue reports, and Stripe transfers distinct; never auto-release orders with
a delivery-issue record, refund/cancellation review, or manual external archive.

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

**Why:** On 2026-10-27 the owner canceled the previously requested “Around the Web”
feature and explicitly required keeping all other marketplace changes.

**How to apply:** Do not reintroduce the canceled feature without a new explicit
owner request. Preserve member listings, checkout and the other approved features.

New paid orders show a five-day ship-by target, but missing it does not
automatically cancel or refund the order. Late orders remain active and may still
be shipped. Only the owner may choose to manually cancel and refund an unshipped
paid order. When that full refund is confirmed, the existing seller cancellation
fee remains $5 plus 2.99% of the original buyer total plus $0.30.

**Why:** The owner explicitly removed automatic refunds after five days while
keeping manual owner control over cancellations and refunds.

**How to apply:** Do not run a deadline-refund worker or block shipment solely
because the target date passed. Keep the target visible and explain that late
orders stay active. A paid order carrying a legacy deadline-cancellation flag
must remain blocked until the owner verifies Stripe has no pending or completed
refund and restores it. Deduct any fee only after an owner-initiated full refund
is confirmed; never reduce a buyer's refund or directly charge a bank/card.

Sellers must still see and acknowledge the five-day ship-by target and the
consequences of a manual owner cancellation before submitting a sale-capable
listing.

**Why:** The owner still wants the shipping expectation and manual-cancellation
fee disclosed to sellers without promising an automatic refund.

**How to apply:** Cover member and Reseller listing entry points, including
duplicates and bucket-page prefills. Pure trade listings have no paid checkout
and should not be forced to acknowledge a paid-order cancellation policy.

An owner may reassign an eligible paid order before shipment, label purchase, delivery issue, or payout transfer. Reassignment changes fulfillment responsibility and the Connect payout destination together, but does not release funds; the existing buyer-acceptance or 24-hour auto-release policy still applies. Record the change and notify the affected buyer and sellers.

**Why:** The owner approved an owner-only reassignment for a paid marketplace order. The change must not bypass buyer protections or the existing payout hold.

**How to apply:** Verify payment and the new seller's active Connect transfer/payout capabilities before changing the order. Preserve the paid amounts and fee snapshots, block orders that have shipped or started payout, and do not bypass the existing delivery-release policy.
