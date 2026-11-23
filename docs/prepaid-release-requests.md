# Buy now on every New Release

All six release categories use the prepaid shopper **Buy now** flow on release
cards and their catalog views. Existing non-new catalog merchandise keeps its
separate marketplace purchase flow.

The owner sets only each release's item/shopper price in the price board.
All six categories require calculated shipping before a new checkout: EasyPost
supplies the rate, and Stripe collects the complete item-plus-shipping total.
There is no fixed-shipping input. Legacy fixed amounts on offers are ignored;
existing checkout and paid-order snapshots retain their saved totals.
Unpriced or paused releases still show Buy now, but open a price-pending notice,
not checkout. Owner links preselect the exact release in the price board.
No payment, purchase, or shopper notification is created until a valid owner
offer is checked out and payment is verified.

Each eligible shopper receives their own notification and can accept or decline.
A decline is private to that shopper, marks their alert read, suppresses pending
opportunity notifications, and leaves the paid request open for others.
First acceptance still creates only one fulfillment order. Buyer/owner history
is retained; declines never initiate refunds.

The additive `declined_by` column stores shopper dismissals internally. Responses
expose only whether the viewer declined, not the other shoppers' identities.
Apply the database schema update when publishing, without replacing member data.

# Christmas Tree Truck prepaid request

The owner approved the returning 2025 red **Holiday Christmas Tree Truck**
for the 2026 Animal Kingdom release at **$55 plus calculated shipping**.
Its catalog/New Releases **Buy now** button opens the active prepaid shopper
offer, not a made-up seller listing.

The buyer sees the signed shipping rate and full total before consenting and
paying. Existing processing fees are deducted from seller proceeds, not charged
again to the buyer. Paid requests notify eligible shoppers; the first acceptance
wins. Unlike the future Figment release, the truck's five-day ship-by target
starts on acceptance. A missed target does not automatically cancel or refund a
paid order. Unassigned requests have no automatic refund deadline;
the owner can cancel and refund them.

An additive, idempotent startup seed creates this explicitly approved offer in
each environment. It preserves subsequent owner price changes or pauses and
never queues a new-design announcement for this re-release. Publish to make the
offer available on the live app; development does not mutate production orders.

# Prepaid release requests

## Owner setup and publishing

- Publish the app to apply the two additive application tables through Replit's managed schema diff. Never copy the development database over member data.
- Open **Owner dashboard → Release request pricing**, choose a current New Release, and configure its item/shopper amount only. Shipping is calculated for the buyer before payment and added to the Stripe checkout total. Prices are USD and each request is for one item, not a multi-unit cart.
- No retail article price is automatically enabled as a prepaid quote. The owner must price sourcing costs, applicable tax, packaging and shopper compensation before enabling a quote.
- Existing **Buy now** listings are unchanged. They still belong to the seller the buyer chose.
- New quote creation is limited to New Releases. Existing quotes remain editable and requestable after the release month until the owner pauses them; previously paid prices never change.

## Figment Holiday Sweater preorder

- Owner approved November 12, 2026: **$55 for the bucket**, plus shipping calculated before payment. This replaces the earlier cost-plus-$15 proposal. The $55 is the app selling price, not an invented Disney retail price.
- This offer is initialized once with the bundled catalog. Later owner price edits or pausing the offer are preserved.
- Existing processing (2.99% + $0.30) and the $5 bucket platform fee remain seller deductions. Do not add another processing fee to the buyer total.
- Shipping uses the existing shipping calculator, EPCOT origin ZIP 32830, and protective-package defaults. The buyer requests a signed, expiring rate for their US ZIP and sees the item/shipping total before agreeing and paying. Changing ZIP invalidates the displayed quote. When live EasyPost rating is configured, failures are explicit and test rates cannot be used for live payments.
- Preserve the shipping quote and immutable total on the request and accepted order. Buyer-specific shipping totals must never share an offer-wide Stripe Price. A saved attempt keeps its original address/total and cannot silently change destination or create another payment.
- Expected festival release is November 27, 2026. Set the accepted preorder ship-by target five days after release or acceptance, whichever is later, so the target does not predate the bucket.
- On the **first production publish/start** that creates this offer, queue one release email per opted-in, group-confirmed member and one private in-app alert per group-confirmed member. Concurrent starts/restarts must not duplicate the campaign. Development restarts never queue this campaign or contact members.
- Email includes the announcement, price, shipping calculation and sourcing/refund disclosures. The existing release-email opt-out and current-design confirmation checks remain enforced.

## Payment and acceptance

- A request starts awaiting payment. Only a server-verified paid Stripe Checkout session becomes an open opportunity.
- The verified session amount/currency/identity and the corresponding successful PaymentIntent/charge must match the immutable request snapshot.
- Eligible, group-confirmed **Disney Shopper** accounts receive private inbox alerts, opted-in device push and individual transactional email. The buyer cannot claim their own request. Shipping addresses are not included in the open queue or alerts.
- Acceptance requires a ready Stripe payout account. A database lock and conditional update assign one winner even if shoppers accept simultaneously.
- Acceptance makes one paid marketplace fulfillment order. Existing fees, shipping labels/tracking, five-day ship-by target, delivery confirmation, owner-managed refunds and payout protections continue to apply. Late orders remain active and can still be shipped. Seller payout does not happen at acceptance.
- Checkout retries use the same buyer-scoped UUID. Browser redirects alone do not prove payment, and a conflict must not silently start another purchase.

## Owner-controlled cancellations and refunds

- Unaccepted requests stay open until a shopper accepts or the owner cancels. There is no age-based expiration or automatic seven-day refund, including for legacy rows with expiry timestamps.
- From **Owner Dashboard → Release orders: pricing, cancellations & refunds**, use **Cancel order & refund** for an unassigned paid request. The confirmation states the full amount, including shipping, and makes clear that shoppers cannot claim it after cancellation.
- Only the owner can initiate a refund. The worker reconciles payments and recovers already initiated failed/pending refunds; it never selects open requests for age-based cancellation. Refunds remain idempotent and are never labeled successful without Stripe confirmation.
- Before any refund API write, the request is durably made unclaimable. Accepted orders use the existing marketplace refund flow instead.
- No scheduled refund-deadline job is required. Autoscale may pause retry work while idle, but the owner can explicitly cancel/refund through the app at any time. No hosting plan was changed.
- Exceptional disputes, partial/manual refunds and old ambiguous checkout attempts require owner review. Do not retry a charge with a different request ID to resolve uncertainty.

## Verification

The backend tests use two real PostgreSQL connections in an isolated temporary schema and mocked Stripe calls. They cover concurrent acceptance, charge verification, private queues, full refunds and lost-response recovery without sending real notifications or charging cards. Browser checks use intercepted API fixtures, not real payments.
