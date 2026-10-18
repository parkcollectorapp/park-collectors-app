---
name: Legacy design confirmations
description: Why historical owner combinations must not be reconstructed from latest membership.
---

Do not fabricate historical confirmation events for legacy or seeded design combinations. Show the history's starting boundary explicitly instead.

**Why:** Earlier combinations overwrote their membership confirmations. The previously owner-confirmed pair establishes identity, but does not supply a reliable original confirmation date or account identifier. A deployment/bootstrap timestamp would falsely present itself as an owner action.

**How to apply:** Record new explicit owner confirmations transactionally. Only add older historical events if the owner supplies verifiable original confirmation details; never infer decisions, dates, or actors from release names or current membership.
