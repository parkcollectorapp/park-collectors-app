# Prepaid release requests

## Owner setup and publishing

- Publish the app to apply the two additive application tables through Replit's managed schema diff. Never copy the development database over member data.
- Open **Owner dashboard → Release request pricing**, choose a current New Release, and configure its item/shopper amount plus fixed shipping. The buyer's total includes shipping. Prices are USD and each request is for one item, not a multi-unit cart.
- No retail article price is automatically enabled as a prepaid quote. The owner must price sourcing costs, applicable tax, packaging and shopper compensation before enabling a quote.
- Existing **Buy now** listings are unchanged. They still belong to the seller the buyer chose.
- New quote creation is limited to New Releases. Existing quotes remain editable and requestable after the release month until the owner pauses them; previously paid prices never change.

## Payment and acceptance

- A request starts awaiting payment. Only a server-verified paid Stripe Checkout session becomes an open opportunity.
- The verified session amount/currency/identity and the corresponding successful PaymentIntent/charge must match the immutable request snapshot.
- Eligible, group-confirmed **Disney Shopper** accounts receive private inbox alerts, opted-in device push and individual transactional email. The buyer cannot claim their own request. Shipping addresses are not included in the open queue or alerts.
- Acceptance requires a ready Stripe payout account. A database lock and conditional update assign one winner even if shoppers accept simultaneously.
- Acceptance makes one paid marketplace fulfillment order. Existing fees, shipping labels/tracking, five-day shipping deadline, delivery confirmation, refunds and payout protections continue to apply. Seller payout does not happen at acceptance.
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
