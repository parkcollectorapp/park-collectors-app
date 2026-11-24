---
name: Brave connector request headers
description: Avoid duplicated Accept headers through the Replit Brave connector.
---

Let the Replit connectors SDK supply Brave's default Accept header.

**Why:** Supplying `accept: application/json` explicitly caused the proxy to send `application/json, application/json`. Brave rejected that combined header with HTTP 422. Omitting the explicit header returned live search results successfully.

**How to apply:** For Brave requests through the connector, omit a redundant Accept header. If Brave returns 422, inspect the validation response before changing search parameters or reconnecting credentials.
