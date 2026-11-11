---
name: Notification navigation
description: Notifications opens private alert history, not delivery preferences.
---

“Notifications” in the app's navigation must open the signed-in member's notification list, including older alerts. Notification settings are a separate destination under Account and must be labeled explicitly.

**Why:** The owner corrected the previous behavior that sent members to settings instead of showing their notifications.

**How to apply:** Keep this distinction consistent across phone and desktop links. Alert history belongs only to its recipient; do not expose other members' alerts or private message text.

Do not infer whether an alert was read from its email/push delivery status, or
mark an entire inbox read just because the member opened the list. Older alerts
without explicit read evidence remain unread.

**Why:** Successful transport does not establish that the recipient saw an
alert. Guessing would hide unread alerts, including older history, from counts.

**How to apply:** Record explicit alert opens and read actions per recipient;
keep reading independent of transport processing and never delete history when
clearing an unread count.
