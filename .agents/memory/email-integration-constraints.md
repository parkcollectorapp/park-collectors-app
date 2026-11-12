---
name: Email integration constraints
description: Resend connection permissions and the distinction between demo delivery and launch-ready sending.
---

All app-sent emails must show **The Park Collectors App** as the sender display
name, not Disney Popcorn Bucket Collectors.

**Why:** The owner explicitly requested the app name on every outgoing email.

**How to apply:** Preserve the verified sending address and reply-to address;
apply this display name consistently across release, welcome, owner, order,
and member notification emails. The Facebook group's name is separate and
should not be renamed as part of email branding.

The project's Resend connection permits sending, but not reading domains or delivery records.

**Why:** A domain-list request returned `restricted_api_key`, while a send using the Resend test sender was accepted. Reconnecting is not necessary for this expected permission boundary.

**How to apply:** Use the existing connector to send. Do not treat a rejected domain-list request as proof the connector is broken, and do not claim inbox delivery was verified from an accepted send response alone.

Live release alerts need a verified sending domain; a Gmail sender address was rejected by Resend.

**Why:** Resend enforces domain ownership for the sender. Its demo sender can test delivery to the account owner's address, but that does not validate the configured live sender.

**How to apply:** Distinguish demo-test acceptance from live alert readiness. Domain verification has been completed; preserve the verified custom-domain sender and the separate contact reply-to address rather than reverting to Gmail as the sender or the Resend demo sender.

Keep the verified-domain sender and contact reply-to address separate; a receiving inbox is not required for the sending address.

**Why:** The owner confirmed that the real-domain test email reached them. This setup works without purchasing another mailbox.

**How to apply:** Preserve this distinction in future email changes. Recheck verification if the sending domain changes, and do not confuse a successful owner test with verification of every member's inbox delivery.
