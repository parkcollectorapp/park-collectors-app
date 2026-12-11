---
name: React Query bundling
description: Production bundling constraint for sharing a QueryClient across the web app and generated workspace hooks.
---

The production web bundle must use one `@tanstack/react-query` instance for both the app's `QueryClientProvider` and hooks imported from the generated workspace API client. Separate peer-resolution instances make hooks report that no query client exists, and the first failing component changes as earlier failures are isolated.

**Why:** The app only worked again after Vite deduplicated React Query in the production bundle; the user confirmed the live app was fixed.

**How to apply:** Keep `@tanstack/react-query` in Vite's `resolve.dedupe` list when changing bundler configuration or workspace dependency resolution. If the same provider error moves between hook-using components in production, inspect duplicated React Query instances before changing individual components.
