# Environment variables for hosting off Replit (Render + Neon)

Every variable the app reads, what it does, and where the value comes from.
Values live in the Render dashboard (service → Environment), never in this
repo. Most values are copied 1:1 from the Replit Secrets panel; the ones
marked **NEW** did not exist on Replit because Replit's connectors/sidecar
provided the service implicitly.

## Hosting layout (how Replit served it vs. Render)

On Replit this was ONE deployment: Replit's application router served the
built Vite frontend and routed `/api` to the Express API on the same
origin. The API does not serve static files itself.

Simplest Render equivalent (in `render.yaml`): two services —

1. **park-collectors-api** (web service): build
   `pnpm install --frozen-lockfile && pnpm --filter @workspace/api-server run build`,
   start `pnpm --filter @workspace/api-server run start`. Render assigns
   `PORT`; the API requires and reads it.
2. **park-collectors-web** (static site): build
   `PORT=23153 BASE_PATH=/ pnpm --filter @workspace/popcorn-collectors run build`
   (Vite requires both vars at build time), publish
   `artifacts/popcorn-collectors/dist/public`, with rewrites `/api/*` →
   the API service (keeps one origin, incl. the Clerk proxy at
   `/api/__clerk`) and `/*` → `/index.html` (SPA fallback).

The database is Neon Postgres; the API gets it via `DATABASE_URL` only.
There are no checked-in Drizzle migrations — after pointing at the fresh
Neon database, run `pnpm --filter @workspace/db run push` once (or let the
API's startup setup run) to create the schema, then import the data dump.

## API service variables

| Variable | Notes |
| --- | --- |
| `DATABASE_URL` | Neon Postgres connection string (use the pooled endpoint). Replaces the Replit Postgres URL after the data import. |
| `PORT` | Set by Render automatically. The API refuses to boot without it. |
| `NODE_ENV` | Set to `production` (also enables the Clerk proxy middleware). |
| `SESSION_SECRET` | Copy from Replit. Signs marketplace bundle links / shipping tokens; changing it invalidates outstanding links. |
| `CLERK_SECRET_KEY` | Copy from Replit. Server-side Clerk auth. |
| `CLERK_PUBLISHABLE_KEY` | Copy from Replit. Used by the API/Clerk middleware. |
| `POPCORN_APP_URL` | `https://buckets.herewegovacations.com`. Public app URL; also a CORS origin source. |
| `POPCORN_ADMIN_EMAIL` | Owner/admin email (`herewegotravel23@gmail.com`). |
| `REPLIT_DOMAINS` | Legacy name, still read by CORS and several route origin allowlists (marketplace, publicMarketplace, releaseRequests). Off Replit it is just a config value: set it to `buckets.herewegovacations.com` (comma-separated if several). `REPLIT_DEV_DOMAIN` is dev-only — leave unset in production. |
| `RESEND_API_KEY` | **NEW.** Direct Resend API key. All app email (welcomes, marketplace, release alerts, owner reports, signup notifications, feedback) now goes straight to `api.resend.com`; on Replit this went through the Replit connector. If unset, sends log a warning and fail soft (callers see a 503) — the server does not crash. |
| `POPCORN_RELEASES_FROM` | Verified sender, e.g. `The Park Collectors App <alerts@updates.herewegovacations.com>`. Copy from Replit. |
| `POPCORN_RELEASES_REPLY_TO` | Reply-to mailbox for release/member email. Copy from Replit. |
| `BRAVE_API_KEY` | **NEW.** Direct Brave Search API key (X-Subscription-Token). Powers release research and catalog web search; on Replit this went through the Replit connector. If unset, catalog search returns no results and release research fails its search step with a clear error. |
| `GCS_SERVICE_ACCOUNT_JSON` | **NEW.** Full Google Cloud service-account key JSON (one line) for the bucket Jeremy owns. Used for photo storage reads/writes and v4 signed upload URLs. Alternative: `GOOGLE_APPLICATION_CREDENTIALS` pointing at a key file. One of the two must be set or storage calls fail. |
| `PRIVATE_OBJECT_DIR` | e.g. `/<new-bucket>/.private`. Same semantics as Replit; only the bucket name changes to the bucket Jeremy owns. |
| `PUBLIC_OBJECT_SEARCH_PATHS` | e.g. `/<new-bucket>/public`. Comma-separated; same semantics as Replit, new bucket name. |
| `STRIPE_SECRET_KEY` | Copy from Replit. |
| `STRIPE_PUBLISHABLE_KEY` | Copy from Replit. Required by `stripeClient.ts` alongside the secret + webhook secret. |
| `STRIPE_WEBHOOK_SECRET` | Copy from Replit; after the move, also update the Stripe webhook endpoint URL to the Render API URL and re-copy if Stripe issues a new secret. |
| `STRIPE_PRICE_ID` / `STRIPE_ANNUAL_PRICE_ID` / `STRIPE_THREE_YEAR_PRICE_ID` | Optional legacy membership price IDs (app is free-to-everyone now); copy from Replit if present. |
| `EASYPOST_API_KEY` | Copy from Replit. Shipping labels/rates. |
| `PRINTIFY_API_TOKEN` | Printify API token (scopes: shops.read, products.read, orders.read, orders.write) for the two print-on-demand tee listings. Set directly in the Render dashboard (not copied from Replit). |
| `PRINTIFY_SHOP_ID` | Printify shop id for the tee listings: `30328968`. Set in the Render dashboard alongside the token. |
| `PRINTIFY_FULFILLMENT_ENABLED` | Optional kill switch. Leave unset (fulfillment on); set to `false` to pause Printify order placement and purchase-time payouts — paid tee orders stay held with a note until it is turned back on. |
| `PRINTIFY_DRY_RUN` | Optional test mode. When `true`, fulfillment records the would-be Printify payload and releases the payout WITHOUT placing a Printify order. Pair with Stripe test mode only; never enable in production. |
| `RELEASE_RESEARCH_TOKEN` | Copy from Replit (must stay ≥32 chars). Bearer token the scheduled release-research caller uses. |
| `AI_INTEGRATIONS_OPENAI_API_KEY` | Still required at import time by `lib/integrations-openai-ai-server` (catalog photo identification route + AI ratings scripts) — it throws if unset. On Replit this was Replit's AI integration key; off Replit set it to a direct OpenAI API key. |
| `AI_INTEGRATIONS_OPENAI_BASE_URL` | Set to `https://api.openai.com/v1` with a direct OpenAI key. |
| `LOG_LEVEL` | Optional; defaults to `info`. |
| `PLAY_REVIEW_EMAIL` / `PLAY_REVIEW_PASSWORD` | Optional; only for Google Play review tooling. Not needed to run the web/API app. |

## Frontend (static site) build-time variables

| Variable | Notes |
| --- | --- |
| `VITE_CLERK_PUBLISHABLE_KEY` | Same Clerk publishable key; baked into the JS bundle at build time. |
| `VITE_CLERK_PROXY_URL` | `https://buckets.herewegovacations.com/api/__clerk` — the API's Clerk proxy path on the public domain. |
| `PORT` / `BASE_PATH` | Build-command only: `PORT=23153 BASE_PATH=/` (Vite config requires both). |

## Scheduled-job callers (scheduled-jobs/*)

These are separate small workers (release research 6 AM ET, owner reports
8 AM ET, marketplace auto-release every 15 min). They need:

| Variable | Notes |
| --- | --- |
| `PARK_COLLECTORS_APP_URL` | HTTPS origin of the published app, e.g. `https://buckets.herewegovacations.com`. |
| `RELEASE_RESEARCH_TOKEN` | Same value as the API's. |

On Render they can be Cron Jobs (paid) or external crons hitting the same
endpoints — a decision still to make; the API itself does not run them.

## Not needed on the new host

`REPLIT_DEPLOYMENT`, `REPLIT_DEV_DOMAIN` (dev only), `REPL_ID`,
`REPLIT_INTERNAL_APP_DOMAIN`, `EXPO_*`, `ANDROID_KEYSTORE_*`,
`PHOTO_SOURCE_DIR`, `PHOTO_MANIFEST_PATH` (one-off photo import scripts),
and `DEFAULT_OBJECT_STORAGE_BUCKET_ID` (was set on Replit but is not read
by app code).
