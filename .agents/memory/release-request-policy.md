---
name: Prepaid new release requests
description: Owner-approved request pricing, first-shopper assignment, payment and refund rules.
---

New Release sourcing requests are paid when submitted. The owner sets the
all-in amount, including item/shopper costs and shipping. Notify all eligible
reseller/Disney Shopper accounts only after payment is verified. The first
eligible acceptance wins; never assign the same paid request to two shoppers.

**Why:** The owner explicitly chose upfront payment, owner-set totals and full
refunds after seven days without acceptance.

**How to apply:** Preserve normal specific-seller Buy now purchases separately.
An accepted request follows existing marketplace fulfillment and post-delivery
payout protections. Checkout retries must preserve the same purchase identity,
including after response loss; a genuinely new purchase needs explicit buyer
intent. Never infer payment from a redirect or notify shoppers about an unpaid
request.

The app stays on Autoscale. In-process refund timers resume on application wake;
traffic-independent deadline execution needs an external scheduled wake/job.

**Why:** Autoscale stops idle instances, and the owner previously chose to retain
Autoscale rather than switch to continuous hosting.

**How to apply:** Be explicit about this operational limitation until a scheduled
deadline job is configured. Do not change hosting or promise precise idle-time
refund execution without completing that setup.
