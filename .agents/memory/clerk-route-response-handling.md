---
name: Clerk route response handling
description: Handles Clerk authentication failures that may already have completed an HTTP response before collector routes run.
---

Collector API routers must check `res.headersSent` before doing work or writing a response. When Clerk has already rejected a request, a downstream handler that sends another 401 can raise `ERR_HTTP_HEADERS_SENT` and hide the useful auth failure.

**Why:** Production logs showed the profile endpoint returning 401 followed by a second-response error from its own unauthorized branch.

**How to apply:** Keep the guard ahead of collector route handlers and test an upstream-auth rejection that calls `next()`. Do not add browser bearer-token handling; the web app relies on Clerk session cookies.
