---
name: Strict API request bodies
description: How this workspace handles OpenAPI schemas that forbid unknown request fields.
---

When an OpenAPI schema sets `additionalProperties: false`, do not assume the generated Zod object rejects unknown fields. Add an explicit allowed-key check in the route handler when the endpoint must reject extra input, and test that behavior.

**Why:** The generated validator accepted and stripped an unsupported evidence field, so the handler would have returned success even though OpenAPI declared the request invalid.

**How to apply:** For strict API request bodies, verify generated runtime behavior and enforce the contract in the server route rather than relying on the schema text alone.
