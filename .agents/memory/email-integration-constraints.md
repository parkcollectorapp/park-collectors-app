---
name: Email integration constraints
description: Resend connection permissions and the distinction between demo delivery and launch-ready sending.
---

The project's Resend connection permits sending, but not reading domains or delivery records.

**Why:** A domain-list request returned `restricted_api_key`, while a send using the Resend test sender was accepted. Reconnecting is not necessary for this expected permission boundary.

**How to apply:** Use the existing connector to send. Do not treat a rejected domain-list request as proof the connector is broken, and do not claim inbox delivery was verified from an accepted send response alone.

Live release alerts need a verified sending domain; a Gmail sender address was rejected by Resend.

**Why:** Resend enforces domain ownership for the sender. Its demo sender can test delivery to the account owner's address, but that does not validate the configured live sender.

**How to apply:** Distinguish demo-test acceptance from live alert readiness. Have the owner verify a domain and configure an address on it before declaring member alerts operational.
