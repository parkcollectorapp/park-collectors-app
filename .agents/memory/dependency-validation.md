---
name: Dependency validation
description: Avoid stale TypeScript declaration results when changing shared validation dependencies.
---

Force-rebuild shared TypeScript project references after upgrading the validation library before diagnosing downstream inference errors.

**Why:** An incremental build retained declarations from the previous Zod major version and produced misleading implicit-any errors in API tests; a forced project-reference rebuild removed them without source changes.

**How to apply:** Run `pnpm exec tsc --build --force` after changing the shared validation dependency, then check downstream packages and exercise the actual request/response schemas.
