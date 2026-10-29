---
name: Member messaging privacy
description: Access, identity privacy, blocking and owner-reporting rules for collector chats.
---

Chat is for signed-in, profile-complete members with unexpired free-year or active paid access. Wishlist
privacy and collection-sharing preferences do not control chat availability.
Only the two participants may read a normal conversation or send in it.

**Why:** The owner requested member-to-member trading conversations without
revealing account emails/phones or linking chat availability to wishlist privacy.

**How to apply:** Return names/initials rather than profile contact fields in
chat identity data. Keep existing membership and Facebook-group access guards.

A block stops new messages in both directions, without deleting history.
Only the blocker may remove their own block. Reports are private to the owner,
who may review the reported conversation context; being owner alone must not
grant access to every unreported private thread.

**Why:** The owner requested explicit block/report controls and private history.

**How to apply:** Authorize every message/history/read/report operation against
conversation membership. Serialize block/send decisions so committed blocks
cannot be bypassed by a simultaneous send. Keep owner report review distinct
from participant-only thread routes.

Notify members of new private messages by email and opt-in browser push. Keep
message-email preferences separate from release marketing and order emails.
Do not include private message contents or contact details in notification
previews; suppress queued alerts once read or blocked, and prevent signed-out
or different-account devices from displaying the previous member's alerts.

**Why:** The owner requested both email and push for new messages; shared-device
notifications must preserve the same privacy as the member-only chat.

**How to apply:** Coalesce message bursts rather than emailing every message.
Enable browser permission only after a member's explicit action, show honest
device/server failures, and retain safe provider-idempotent retries.
