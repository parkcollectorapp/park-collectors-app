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
