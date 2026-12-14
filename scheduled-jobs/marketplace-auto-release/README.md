# Marketplace delivery auto-release — separate Scheduled project

This job calls the published Park Collectors API. It needs no database, Stripe, or email credentials.

## Setup

1. Publish the main Park Collectors app with the marketplace auto-release API route.
2. Create a separate Node.js Replit project for this folder, or add these files to an existing scheduled project without changing its other jobs.
3. Add the existing `RELEASE_RESEARCH_TOKEN` to that project's Secrets. Never paste the token into chat or source code.
4. Set `PARK_COLLECTORS_APP_URL` to the published app's HTTPS origin, such as `https://buckets.herewegovacations.com`.
5. Run `node worker.mjs --check`. It verifies authorization and API readiness without moving funds.
6. Configure a Scheduled deployment with command `node worker.mjs`, cron schedule `*/15 * * * *`, and timezone `UTC`.
7. Publish the scheduled project and confirm a successful run in its publishing history.

The API releases verified marketplace payouts after 24 hours from the app-recorded delivery time. It does not use a carrier scan as delivery confirmation. It skips any order with a delivery-issue record, open refund/cancellation review, manual external archive, or existing transfer.

Once an order is released, the API adds a system-labeled 5-star seller rating if no buyer review or delivery issue was recorded by the 24-hour mark. The automatic rating has no buyer name or comment, is clearly labeled as automatic, and counts in the seller's average. Guest orders are eligible. Eligible delivered orders already past 24 hours are included on the first scheduled run.
