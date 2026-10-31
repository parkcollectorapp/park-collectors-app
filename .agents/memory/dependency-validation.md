---
name: Dependency validation
description: Avoid stale TypeScript declaration results when changing shared validation dependencies.
---

Force-rebuild shared TypeScript project references after upgrading the validation library before diagnosing downstream inference errors.

**Why:** An incremental build retained declarations from the previous Zod major version and produced misleading implicit-any errors in API tests; a forced project-reference rebuild removed them without source changes.

**How to apply:** Run `pnpm exec tsc --build --force` after changing the shared validation dependency, then check downstream packages and exercise the actual request/response schemas.

The API generator may infer React Query v4 in the pnpm workspace even when the app uses v5.

**Why:** Orval's installed-version detection has emitted v4 hook options that require a query key when supplying partial query settings; the generated code can succeed while the app's type check fails.

**How to apply:** Treat the generated hook signatures and app type check as authoritative, not generation success alone. Supply the generated query-key helper when configuring query options; do not hand-edit generated types.
