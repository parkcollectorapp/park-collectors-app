---
name: Owner financial reporting
description: Distinguish membership receipts, platform marketplace earnings, and funds owed to sellers.
---

The owner wants monthly membership and marketplace reports separated in the owner dashboard.
Marketplace buyer totals are not the platform's earnings: they include shipping and seller proceeds.
Treat platform fees as earned only when delivery has been confirmed and the seller transfer released,
not when buyer funds are first collected. Keep membership receipts explicitly separate from profit.

**Why:** The owner asked how much the app makes each month. Counting held marketplace funds as
income would overstate earnings and include money owed to members.

**How to apply:** Preserve separate collected, refunded, processing-allowance and seller-payout
figures. Label the accounting basis and timezone. Never substitute a failed provider query with
zero revenue or describe processing allowances as actual Stripe expenses.
