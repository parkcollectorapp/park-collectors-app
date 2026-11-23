---
name: Background hosting
description: Autoscale hosting and the separate scheduled project chosen for daily release research.
---

Keep the main app on Autoscale. For daily release research, the owner chose a
separate Replit Scheduled project, not a switch of the main app to Reserved VM.

**Why:** The owner subsequently requested Autoscale to avoid Reserved VM hosting
and explicitly chose a separate Scheduled project for the daily release search
on 2026-11-09. This supersedes the earlier Reserved VM hosting preference.

**How to apply:** Do not replace the main app's deployment target to install the
research schedule. The owner must separately create and publish the scheduled
project. Confirm execution from its publishing history before calling it active.
This decision alone does not make other in-process workers (refunds, queued
notifications) reliable while Autoscale sleeps; those need their own verified
scheduling. Shipping-deadline auto-refunds were later removed by the owner.
Do not promise exact-time execution during outages.
