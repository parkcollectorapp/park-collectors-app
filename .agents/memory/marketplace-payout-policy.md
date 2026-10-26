---
name: Marketplace payout policy
description: Owner-approved fee, delivery-release rules and safety constraints for Stripe Connect marketplace sales.
---

All sale payments must go through the platform using Stripe Connect separate
charges and transfers. Sellers receive item plus shipping minus **5% of the
entire buyer total**, rounded to cents. Do not additionally deduct Stripe fees
from that promised net.

**Why:** The owner explicitly requested platform-mediated sales, no personal
bank custody, and release only after shipment is confirmed delivered.

**How to apply:** No destination transfer at checkout and no time-based release.
Only the buyer's receipt confirmation or owner's tracking-based delivery
confirmation authorizes release. Keep order data if membership lapses.

Require manual platform payouts before live marketplace checkout; do not
silently change account-wide payout settings. Ordinary separate charges are
not protected escrow, and Stripe's country-specific holding limits still apply.

**Why:** An automatic platform payout can send seller-intended funds to the
owner's bank before delivery. Changing the global schedule also affects
membership revenue.

**How to apply:** Report missing Connect enablement or payout setup honestly.
Keep sandbox simulations distinct from real Stripe onboarding/transfers, and
do not claim full payment verification while external setup blocks it.
