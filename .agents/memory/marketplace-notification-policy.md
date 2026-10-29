---
name: Marketplace transaction notifications
description: Owner requirements and safety boundaries for buyer and seller order emails.
---

Send transaction emails to both parties for verified purchase payment, saved
shipment tracking, and confirmed delivery.

**Why:** The owner requested automatic buyer confirmations, seller sale notices,
and shipping/delivery updates rather than relying on members opening My orders.

**How to apply:** Treat these as order-related emails, independent of optional
new-release marketing preferences. Do not backfill historical sale confirmations,
expose the other member's email/phone, claim carrier-confirmed delivery when it
was manually confirmed, or describe a delivery notice as proof of payout success.
Keep email delivery independent of payment-provider availability and retain
durable, deduplicated retries; never blindly resend uncertain emails beyond the
provider's idempotency window.

Also send opt-in browser push to the seller when payment is verified. A listing
creation, checkout start, or unverified payment must never announce a sale.
Keep the existing transactional sale email rather than sending a second copy.

**Why:** The owner requested email and push when a member sells a listing.

**How to apply:** Persist the sale alert with the verified order transition;
only notify registered devices belonging to that seller's current account.
