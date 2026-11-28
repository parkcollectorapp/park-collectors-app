---
name: Prepaid new release requests
description: Owner-approved pricing, first-shopper assignment and owner-controlled cancellations.
---

New Release sourcing requests are paid upfront at an owner-set item price plus
buyer-specific calculated shipping. Notify eligible reseller/Disney Shopper
accounts only after payment is verified. First acceptance wins; never assign
two shoppers.

There must be **no fixed shipping option** in Set request prices, for any
release category. The owner enters only the item/shopper amount. EasyPost
supplies the shipping quote and Stripe collects the complete total.

**Why:** The owner explicitly corrected the fixed-shipping form: “there should
not be a fixed shipping option. Shipping is calculated by stripe and easypost.”

**How to apply:** Require a signed buyer/destination-specific quote for each new
checkout, ignore legacy fixed amounts on offers, and display item price plus
calculated shipping. Keep already-started checkout and paid-order snapshots
unchanged; never silently reprice them or add seller-paid processing a second time.

Every New Releases item, across all six categories, must have **Buy now** for
the prepaid shopper flow rather than a specific marketplace seller. The owner
sets each selling price individually; never assume every release is $55.
An unpriced or paused release must explain that owner pricing is needed and
must not create a paid order or notify shoppers.

**Why:** The owner requested Buy now on all new releases, with accept/decline
for shopper accounts, and chose “Set each price myself.”

**How to apply:** Keep price entry available from the targeted release and
notify eligible shoppers only after verified payment. Decline belongs to that
shopper only: dismiss their opportunity and alert, leave the buyer's order
open for everyone else, and do not refund or cancel it. First acceptance
still wins atomically.

Use “Preorder” only while an explicitly configured release date is still in
the future in America/New_York. On the release date and afterward, label the
same purchase path “Buy now”; do not disable buying when preorder status ends.

**Why:** The owner wants preorders to stop when a release goes on sale and
regular buying to take over without a gap.

**How to apply:** Compare date-only releases using the Eastern calendar day.
Switch the call-to-action, checkout copy, and release announcement wording at
the date boundary. Keep the existing fulfillment deadline protection for
preorders already paid or accepted.

Use the same eligibility rules for the feed and owner pricing. Historical
source formats that report park availability without an explicit status are
not automatically ineligible.

**Why:** Legitimate November park releases were excluded solely because older
source records omitted the newer status field. Missing metadata is not
evidence that an otherwise sourced item was never released.

**How to apply:** Use sourced release/report dates for available legacy records,
preserve explicit TBA announcements, and retain all park-only/retailer exclusions.

For Figment Holiday Sweater, the owner set a **$65
bucket price**, with shipping calculated for the buyer before payment. Keep the
existing seller-paid processing deduction; do not add it again to the buyer total.

**Why:** The owner updated the Figment Holiday Sweater preorder from $55 to $65
and retained calculated shipping and existing processing treatment.

**How to apply:** Show the complete item-plus-shipping total before consent/payment.
The preorder is for the November 27, 2026 festival release. Accepted preorders
must not trigger an overdue-shipping refund before release: count the five-day
shipping window from release or acceptance, whichever is later. Shipping is
calculated from EPCOT using the existing protective-package defaults; seller
acceptance includes agreement to that shipping amount.

Unassigned requests remain open indefinitely. Do not automatically expire,
cancel or initiate refunds after seven days or any other elapsed period.
The owner decides when sourcing is unsuccessful and uses the Owner Dashboard
to cancel the unassigned order and issue a full refund.

**Why:** The owner explicitly replaced the earlier seven-day automatic refund
choice: “I want to have the option in Owner Dashboard to cancel order and refund
if I cant find a shopper/reseller to fulfill the order.”

**How to apply:** Remove age-based queue/acceptance restrictions and countdowns,
including for older records with legacy expiry timestamps. Only the owner can
initiate cancellation; background recovery may finish an already initiated
refund, never start one merely because an order is old. Preserve cancellation
and refund history. Keep buyer disclosures consistent. A scheduled deadline
job is not a prerequisite for these requests.

Normal specific-seller Buy now purchases remain separate. Accepted requests
use existing marketplace fulfillment and post-delivery payout protections;
this policy does not change accepted-order shipping obligations. Preserve
purchase identity on retries and never infer payment from a redirect.

The owner also authorized a prepaid shopper request for the returning red
Holiday Christmas Tree Truck at **$55 before calculated shipping**.

The owner separately set the **Mickey Train Light-Up** bucket selling price
to **$55**. This is a selling price, not a change to Disney's sourced retail cost.

**Why:** The owner chose prepaid shopper requests rather than waiting for a
marketplace seller, then explicitly supplied the $55 bucket selling price.

**How to apply:** Treat this as an already-available Animal Kingdom re-release,
not a future Figment preorder. Its shipping obligation starts at shopper
acceptance. Do not reuse Figment's November 27 not-before date or trigger a
new-design announcement campaign.
