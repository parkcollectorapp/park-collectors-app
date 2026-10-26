# Marketplace payments (draft)

## Business rules

- Sale listings require an item price (minimum $0.50) and seller-set shipping
  (zero is allowed). Trade-only listings have no payment button.
- Show the seller: **A 5% seller fee is deducted from your payout.**
- Buyer total is item plus shipping. Fee is 5% of that total, rounded to cents.
  Seller transfer is total minus fee. Stripe processing fees are borne by the
  platform, not additionally deducted from the promised seller net.
- Listings may be created before payout onboarding, but checkout is blocked
  until the seller's Express account is submitted, payouts enabled and
  transfers capability active. Both buyer and seller must have eligible
  membership when checkout starts.
- Checkout charges the platform. It does **not** automatically transfer funds.
  A buyer can confirm receipt only after shipment. The owner can confirm
  delivery after checking tracking, then release separately. No timer releases
  seller funds.
- This is delayed transfer, **not regulated escrow or protected fund
  segregation**. The platform is responsible for Stripe fees, refunds and
  disputes.
- This initial implementation uses USD, card payments and the platform's
  country for Express onboarding and shipping addresses. It does not promise
  worldwide seller onboarding or cross-border transfers.

## Owner configuration before real sales

1. Enable **Stripe Connect** on the same Stripe platform account/sandbox as the
   application's existing environment credentials. The current sandbox rejected
   Express account creation with: “You can only create new accounts if you've
   signed up for Connect.”
2. Complete any Stripe platform business/Connect setup. Sellers then finish
   their own Express identity/bank onboarding using the app's payout button.
3. Set the **platform's** payout schedule to **manual** before accepting live
   marketplace sales. Otherwise automatic bank payouts could remove funds
   intended for sellers. The application blocks live checkout unless this
   setting is manual; it never changes the account-wide setting itself. This
   also affects when membership revenue reaches the platform bank account.
4. Keep the existing environment-only `STRIPE_SECRET_KEY`,
   `STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET`, and `STRIPE_PRICE_ID`.
   Connect uses the same platform key; there is no separate seller API key.
   `STRIPE_PRICE_ID` remains the membership subscription price.
5. The existing `/api/stripe/webhook` endpoint must receive
   `checkout.session.completed`, `checkout.session.expired`, `charge.refunded`,
   `charge.dispute.created`, `refund.updated`, and `refund.failed`, in addition
   to existing membership subscription events. Use that endpoint's signing
   secret. Keep test and live credentials/endpoints separate.
6. Approve the new database tables/columns during the next publish, then run
   a complete sandbox purchase through a fully onboarded seller before opening
   marketplace sales. This change does not publish anything automatically.

Stripe holding periods depend on country and account conditions. The owner
must monitor unresolved orders and refund/cancel them where needed, rather than
assuming Stripe funds can be held indefinitely. See
https://docs.stripe.com/connect/manual-payouts and
https://docs.stripe.com/connect/separate-charges-and-transfers.

## Database changes

Existing `listings`: `shipping_price` numeric(10,2), default 0; `status` text,
default `listed` (then `reserved` or `sold`). Existing listings retain their
previous item price and have zero shipping until edited.

New `seller_payout_accounts`: member reference, unique Stripe Connect account ID,
creation timestamp.

New `marketplace_orders`: order ID, optional listing reference, buyer/seller
references, bucket ID/name snapshot, seller Connect account snapshot, state;
integer-cent item/shipping/gross/fee/net; unique Checkout, payment intent,
charge, transfer and refund IDs; carrier/tracking; private shipping details;
delivery-confirming member; created/paid/shipped/delivered/released/refunded
timestamps.

Listing reservations and row/advisory locks prevent multiple buyers or
simultaneous release/refund. Stable Stripe idempotency keys and recovery of a
previous transfer protect retries. Orders keep their historical snapshots if a
listing is later removed. Private shipping details are only returned to the
buyer, seller and owner.

Unpaid checkout can be canceled (Stripe session is expired first). Owner
refunds are full refunds before seller transfer. Disputes, failed refunds and
partial dashboard refunds block release and require owner review in Stripe.
An external full refund after a transfer attempts a matching transfer reversal;
availability/recovery failures require Stripe/owner handling.

## Verification

The isolated PostgreSQL service test uses temporary tables and a simulated
Stripe adapter to verify the entire lifecycle, signed event validation, 5%
calculation, duplicate-event/release protection, cancellation, refunds and
owner-confirmed delivery. Real member records are not changed.

The sandbox connectivity probe creates/then expires a real Checkout session.
Stripe retains session/event history and Stripe-generated inline product
records (Stripe rejects archiving those automatically generated products).
It cannot verify real seller onboarding or transfers until Connect is enabled.
Browser-only fixture checks must not be represented as actual Stripe payments.
