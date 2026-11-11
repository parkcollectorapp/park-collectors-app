---
name: In-app marketplace postage
description: Financial and fulfillment rules for EasyPost label purchases.
---

Postage bought inside the app is billed to the platform's EasyPost account and
deducted, once, from the seller's proceeds. Shipping collected from the buyer
remains unchanged; never charge the buyer again or also pay the seller the
postage already paid by the platform.

**Why:** The owner approved adding in-app shipping-label purchases. The platform
pays EasyPost, so failing to deduct that expense would pay shipping twice.

**How to apply:** Show the exact selected postage and revised seller payout
before explicit purchase confirmation. A rate estimate is not a purchased label.
Do not buy live postage for a test payment or test postage for a live payment.
Retrieve an uncertain purchase before any retry; never blindly buy another
label. Unresolved label charges must block payout and order changes until
reconciled or reviewed.

A purchased label supplies tracking but does not prove physical shipment or
delivery.

**Why:** Sellers may print a label before handing a parcel to the carrier.

**How to apply:** Preserve the separate shipment confirmation and existing
delivery-confirmation requirement for collection additions and seller payout.
Buyer order refunds do not automatically refund unused EasyPost postage; make
that separate owner action clear.

Keep order tracking visible to buyers, sellers, and the owner, including after
delivery. The owner wants tracking progress inside the app, not an outbound
carrier website link. EasyPost tracking is authorized, including standalone
trackers for labels purchased elsewhere.

**Why:** After reviewing direct-carrier limitations and tracking fees, the owner
explicitly reversed the earlier rejection and requested EasyPost tracking.

The owner identified USPS, FedEx, and UPS as the carriers sellers use.

**Why:** These are the three carriers the owner selected for order tracking.

**How to apply:** Reuse purchased-label trackers and retrieve existing standalone
trackers before creating any. Do not repeatedly register trackers on refresh or
re-register old/completed shipments outside provider deduplication protection.
Tracking fees are platform EasyPost costs, not a newly authorized buyer charge
or seller deduction. Clearly identify test-mode responses and provider failures.
Preserve the distinction between tracking/label creation, confirmed shipment,
and confirmed delivery. Carrier status alone must not release seller funds.
