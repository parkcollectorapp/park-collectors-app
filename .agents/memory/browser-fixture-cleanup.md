---
name: Temporary browser fixture cleanup
description: Resource failure caused by deleting temporary Vite fixtures while test pages remain open.
---

Close every temporary fixture page owned by a testing run before deleting its
HTML/component files. Do not close user pages or other agents' pages.

**Why:** Leaving fixture tabs open after deletion left Chromium renderers
consuming CPU for many minutes; subsequent checks timed out despite valid code.
Closing only those fixture pages restored normal verification speed.

**How to apply:** Put page closure before file cleanup in test teardown. If
otherwise-fast checks suddenly hang after browser verification, inspect owned
fixture cleanup before repeatedly rerunning builds or changing application code.
