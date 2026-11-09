# Daily release search — separate Scheduled project

This folder is a standalone Node.js project. Do not change the main app from Autoscale.

## Before it can run

1. Add `RELEASE_RESEARCH_TOKEN` to the main app's Secrets: choose a random value at least 32 characters long. Never paste it into chat or source code.
2. Publish **the main Park Collectors app** with that secret, the new API routes, and the two new database tables.
3. Create a **separate Node.js Replit project** using Node 22 or newer and copy this folder's files into its root. It does not need the main app's source code or database. No packages need installing.
4. Add the **same** `RELEASE_RESEARCH_TOKEN` through the separate project's Secrets.
5. Set the non-secret environment variable `PARK_COLLECTORS_APP_URL` to `https://buckets.herewegovacations.com`, the verified current published URL. It must be the main app's HTTPS origin, not its private development preview.
6. Run `node worker.mjs --check`. This checks endpoint authorization and database access, not Brave or the schedule.
7. Run `node worker.mjs` once. Confirm **12/12 searches completed** in its logs and the corresponding run in the main app's Owner dashboard.
8. Open Publishing in **the separate project**, choose **Scheduled**, and set:
   - Run command: `node worker.mjs`
   - Schedule: every day at **6:00 a.m.**
   - Cron, if requested: `0 6 * * *`
   - Time zone: **America/New_York** (handles daylight saving automatically)
9. Publish that separate project. Check its next scheduled time and then a scheduled execution in publishing history. A successful manual run alone does **not** prove the daily schedule is active.

The scheduled project only wakes the main app through a narrowly authorized HTTPS endpoint. Brave remains connected to the main app; do not copy Brave, database, Stripe, EasyPost, or Resend credentials into the scheduled project.

## What the daily search does

- Searches all six categories: Popcorn Buckets, Sippers, Pins, Loungefly, Ears, and Medallions.
- Runs one U.S. parks query and one international parks query for each category, including Tokyo, Paris, Hong Kong, and Shanghai.
- Requests English-language results from Brave with a **past-week** freshness filter, up to 20 results per query.
- Saves linked **source articles** for private owner review. Search scope is not a claim that a product released at every park in that scope.
- Canonicalizes article URLs, removes tracking parameters, and does not create duplicate source rows across queries or days.
- Runs at most once successfully per Eastern calendar day. Failed or partial runs can be retried, and abandoned runs can be reclaimed after 15 minutes.
- Stores failures as failures rather than reporting a misleading empty successful search.

## Approval and catalog publishing

Owner dashboard → **Release research** is the private review inbox. Review source articles, select **Keep for catalog update**, or dismiss them.

**Important:** keeping/approving a source is not automatic catalog publication. Search results are articles, not verified product records. The owner must verify individual products, release dates, photos, returning designs, and duplicates, then request the catalog update. This first version does not import approved articles into catalog records automatically. No member release emails or alerts are sent by research or source approval.

## Costs and limits

This keeps the main app on Autoscale, but does not make research free. Scheduled compute and Brave usage may incur charges. A normal completed day uses 12 searches; provider retries can use additional calls. Each HTTPS attempt has an eight-minute timeout, with up to three attempts for temporary failures. Check both projects' publishing history when diagnosing a missed run.
