---
name: Notification navigation
description: Notifications opens private alert history, not delivery preferences.
---

“Notifications” in the app's navigation must open the signed-in member's notification list, including older alerts. Notification settings are a separate destination under Account and must be labeled explicitly.

**Why:** The owner corrected the previous behavior that sent members to settings instead of showing their notifications.

**How to apply:** Keep this distinction consistent across phone and desktop links. Alert history belongs only to its recipient; do not expose other members' alerts or private message text.

Keep the notification shortcut and unread count visible on desktop as well as
phones; notification access must not depend on installing the phone app.

**Why:** The owner explicitly required notifications on desktop, not only the
phone app.

**How to apply:** Preserve access at every screen width when changing header
navigation, using the same member inbox and read state across devices.

The main notification inbox contains only unread alerts. Opening an alert or
explicitly marking it read moves it into a separate Read box; retain that history.

**Why:** The owner asked that viewed notifications leave the main list and go
into an archive or read box instead.

**How to apply:** Filter both pages and counts by read state on the server.
Keep read history accessible on desktop and phone, and never archive alerts
merely because the member loaded the inbox.

Do not infer whether an alert was read from its email/push delivery status, or
mark an entire inbox read just because the member opened the list. Older alerts
without explicit read evidence remain unread.

**Why:** Successful transport does not establish that the recipient saw an
alert. Guessing would hide unread alerts, including older history, from counts.

**How to apply:** Record explicit alert opens and read actions per recipient;
keep reading independent of transport processing and never delete history when
clearing an unread count.
