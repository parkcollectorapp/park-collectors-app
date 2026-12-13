# Owner daily email reports — separate Scheduled project

This standalone Node.js job calls the published app. It does not need database credentials, Stripe credentials, or email-provider credentials.

## Setup

1. Publish the main Park Collectors app with the daily-report API route.
2. Create a separate Node.js Replit project using Node 22 or newer and copy this folder's files into its root.
3. Add the existing `RELEASE_RESEARCH_TOKEN` to that scheduled project's Secrets. Never paste the value into chat or source code.
4. Set `PARK_COLLECTORS_APP_URL` to the published app's HTTPS origin, such as `https://buckets.herewegovacations.com`.
5. Run `node worker.mjs --check` to verify scheduler authorization and the published app route.
6. Run `node worker.mjs` once and confirm that the two emails arrive.
7. In the scheduled project's Publishing settings, choose **Scheduled**, set the command to `node worker.mjs`, set the schedule to every day at **8:00 a.m.**, and choose **America/New_York**.
8. Publish the scheduled project and confirm a successful scheduled execution in its publishing history.

The app sends one signup-count email and one marketplace-sales email for the previous Eastern calendar day. Delivery records prevent duplicate emails when a run is retried. A failed email can retry on the next run. Do not add email or database credentials to this scheduled project.
