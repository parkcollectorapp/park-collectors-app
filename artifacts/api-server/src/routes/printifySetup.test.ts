import assert from "node:assert/strict";
import { after, mock, test } from "node:test";
import express from "express";
import { once } from "node:events";

const token = "fixture-printify-setup-scheduler-token-long-enough";
let statusCalls = 0;
let runCalls = 0;
let runResult: unknown;
const oldToken = process.env.RELEASE_RESEARCH_TOKEN;
process.env.RELEASE_RESEARCH_TOKEN = token;

const statusFixture = {
  ready: true,
  printifyConfigured: true,
  tokenPresent: true,
  shopIdPresent: true,
  fulfillmentEnabled: true,
  dryRun: false,
  products: [
    { productId: "6b381b2c0a58829a600f6b5e", title: "Disney Popcorn Bucket Collectors Group Tee", seeded: false, listingId: null },
    { productId: "6b381bfb62423777100f89c8", title: "The Park Collectors App Tee", seeded: false, listingId: null },
  ],
};
const okReport = {
  status: "ok",
  shopCheck: {
    attempted: true, accepted: true, printifyOrderId: "po_check_1",
    externalId: "pca-shop-check-1767225600", cancelled: true, error: null,
  },
  seed: {
    tees: [
      { productId: "6b381b2c0a58829a600f6b5e", title: "Disney Popcorn Bucket Collectors Group Tee", status: "created", listingId: 501, variantCount: 5, shippingFirstCents: 539, shippingAdditionalCents: 200 },
      { productId: "6b381bfb62423777100f89c8", title: "The Park Collectors App Tee", status: "created", listingId: 502, variantCount: 5, shippingFirstCents: 539, shippingAdditionalCents: 200 },
    ],
  },
  seedError: null,
};
runResult = okReport;

mock.module(new URL("../lib/releaseResearch.ts", import.meta.url).href, {
  namedExports: {
    researchTokenMatches: (header: unknown) => header === `Bearer ${token}`,
  },
});
mock.module(new URL("../lib/printifySetup.ts", import.meta.url).href, {
  namedExports: {
    getPrintifySetupStatus: async () => { statusCalls++; return statusFixture; },
    runPrintifySetup: async () => { runCalls++; return runResult; },
  },
});

const router = (await import("./printifySetup")).default;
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

test("only authorized scheduled calls can read or run printify setup", async () => {
  assert.equal((await fetch(`${base}/internal/printify-setup/status`)).status, 401);
  assert.equal((await fetch(`${base}/internal/printify-setup/run`, { method: "POST" })).status, 401);
  assert.equal((await fetch(`${base}/internal/printify-setup/status`, {
    headers: { Authorization: "Bearer wrong-token" },
  })).status, 401);
  assert.equal(statusCalls, 0);
  assert.equal(runCalls, 0);

  const headers = { Authorization: `Bearer ${token}` };
  const status = await fetch(`${base}/internal/printify-setup/status`, { headers });
  assert.equal(status.status, 200);
  assert.deepEqual(await status.json(), statusFixture);

  const run = await fetch(`${base}/internal/printify-setup/run`, { method: "POST", headers });
  assert.equal(run.status, 200);
  assert.deepEqual(await run.json(), okReport);
  assert.equal(runCalls, 1);

  // Not configured on the service is a 503, with the report still in the
  // body so the caller can see why.
  runResult = { status: "not_configured", shopCheck: null, seed: null, seedError: null };
  const unconfigured = await fetch(`${base}/internal/printify-setup/run`, { method: "POST", headers });
  assert.equal(unconfigured.status, 503);
  assert.equal(((await unconfigured.json()) as { status: string }).status, "not_configured");
  runResult = okReport;
});
