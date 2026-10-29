---
name: Always-on background processing
description: Hosting decision for deadline refunds and queued member notifications.
---

Use Reserved VM hosting for the published app rather than traffic-dependent
Autoscale while its background workers run inside the API process.

**Why:** On 2026-10-29 the owner selected Reserved VM after being told about its
fixed monthly hosting cost. Shipping-deadline refunds and queued notifications
must continue processing when there are no visitors.

**How to apply:** Preserve this hosting choice when changing deployment
configuration. A draft configuration change does not change the running
deployment: the owner must review hosting costs and production schema changes
when publishing. Do not promise exact-time processing during provider failures
or server outages, and do not publish without the owner's instruction.
