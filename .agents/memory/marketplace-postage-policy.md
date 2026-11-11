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
carrier website link. Do not use EasyPost or a paid tracking aggregator to
retrieve status or register trackers.

**Why:** The owner explicitly requested in-app progress and rejected EasyPost
tracking because of its additional charges. This does not cancel the approved
EasyPost shipping-label purchase feature.

The owner identified USPS, FedEx, and UPS as the carriers sellers use.

**Why:** These are the three carriers the owner selected for direct tracking.

**How to apply:** Scope carrier-access research and setup to these carriers;
do not add another aggregator or carrier without a concrete need.

**How to apply:** Use an authorized direct carrier connection only after checking
its access terms and costs. Do not assume arbitrary USPS tracking is free.
Until direct access is available, clearly show that live tracking is not
connected; never fabricate carrier scans or fall back to a paid provider.
Preserve the distinction between tracking/label creation, confirmed shipment,
and confirmed delivery. Carrier status alone must not release seller funds.
