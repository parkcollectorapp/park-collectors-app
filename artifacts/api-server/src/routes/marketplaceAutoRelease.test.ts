import assert from "node:assert/strict";
import { after, mock, test } from "node:test";
import express from "express";
import { once } from "node:events";

const token = "fixture-marketplace-payout-scheduler-token-long-enough";
let calls = 0;
const oldToken = process.env.RELEASE_RESEARCH_TOKEN;
process.env.RELEASE_RESEARCH_TOKEN = token;

mock.module(new URL("../lib/releaseResearch.ts", import.meta.url).href, {
  namedExports: {
    researchTokenMatches: (header: unknown) => header === `Bearer ${token}`,
  },
});
mock.module(new URL("../lib/marketplace.ts", import.meta.url).href, {
  namedExports: {
    withMarketplace: async (work: (service: { runAutomaticDeliveryReleases: () => Promise<unknown> }) => Promise<unknown>) =>
      work({ runAutomaticDeliveryReleases: async () => { calls++; return { eligible: 3, released: 2, feedbackAdded: 1, failed: 1, printify: { retried: 1, released: 1, synced: 2, paymentRequired: 0, failed: 0 } }; } }),
  },
});
mock.module(new URL("../stripeClient.ts", import.meta.url).href, {
  namedExports: { stripeReady: () => true },
});

const router = (await import("./marketplaceAutoRelease")).default;
const app = express();
app.use("/api", router);
const server = app.listen(0, "127.0.0.1");
await once(server, "listening");
const address = server.address();
if (!address || typeof address === "string") throw new Error("Missing fixture server address.");
const base = `http://127.0.0.1:${address.port}/api`;

after(async () => {
  await new Promise<void>(resolve => server.close(() => resolve()));
  if (oldToken === undefined) delete process.env.RELEASE_RESEARCH_TOKEN;
  else process.env.RELEASE_RESEARCH_TOKEN = oldToken;
  mock.restoreAll();
});

test("only authorized scheduled calls can run automatic payouts", async () => {
  const before = calls;
  assert.equal((await fetch(`${base}/internal/marketplace-auto-release/status`)).status, 401);
  assert.equal((await fetch(`${base}/internal/marketplace-auto-release/run`, { method: "POST" })).status, 401);
  assert.equal(calls, before);

  const headers = { Authorization: `Bearer ${token}` };
  const status = await fetch(`${base}/internal/marketplace-auto-release/status`, { headers });
  assert.equal(status.status, 200);
  assert.deepEqual(await status.json(), { ready: true });
  const run = await fetch(`${base}/internal/marketplace-auto-release/run`, { method: "POST", headers });
  assert.equal(run.status, 200);
  assert.deepEqual(await run.json(), { eligible: 3, released: 2, feedbackAdded: 1, failed: 1, printify: { retried: 1, released: 1, synced: 2, paymentRequired: 0, failed: 0 } });
  assert.equal(calls, before + 1);
});
