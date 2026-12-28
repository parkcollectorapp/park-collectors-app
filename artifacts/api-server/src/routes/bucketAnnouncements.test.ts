import assert from "node:assert/strict";
import { after, mock, test } from "node:test";
import express from "express";
import { once } from "node:events";

const token = "fixture-bucket-announcement-scheduler-token-long-enough";
const oldToken = process.env.RELEASE_RESEARCH_TOKEN;
process.env.RELEASE_RESEARCH_TOKEN = token;
let receivedRunOptions: unknown;

mock.module(new URL("../lib/releaseResearch.ts", import.meta.url).href, {
  namedExports: {
    researchTokenMatches: (header: unknown, secret?: string) =>
      header === `Bearer ${secret ?? token}` && (secret ?? token) === token,
  },
});
mock.module(new URL("../lib/bucketAnnouncementMonitor.ts", import.meta.url).href, {
  namedExports: {
    getBucketAnnouncementStatus: async () => ({
      ready: true, enabled: true, lastRun: null, ownerShippingProfilePresent: false,
      sources: ["disneyparksblog.com", "disneyfoodblog.com", "wdwnt.com", "mickeyviews.com"],
    }),
    runBucketAnnouncementMonitor: async (options: unknown) => {
      receivedRunOptions = options;
      return {
        status: "completed", checked: {}, newAnnouncements: [],
        skipped: { skipped_not_new: 0, skipped_rerelease: 0, skipped_duplicate: 0 }, errors: [],
      };
    },
  },
});

const router = (await import("./bucketAnnouncements")).default;
const app = express();
app.use(express.json());
app.use("/api", router);
const server = app.listen(0, "127.0.0.1");
await once(server, "listening");
const address = server.address();
if (!address || typeof address === "string") throw new Error("Missing test server address.");
const base = `http://127.0.0.1:${address.port}/api`;

after(async () => {
  await new Promise<void>(resolve => server.close(() => resolve()));
  if (oldToken === undefined) delete process.env.RELEASE_RESEARCH_TOKEN;
  else process.env.RELEASE_RESEARCH_TOKEN = oldToken;
  mock.restoreAll();
});

test("bucket announcement endpoints require the shared Bearer scheduler token", async () => {
  assert.equal((await fetch(`${base}/internal/bucket-announcements/status`)).status, 401);
  assert.equal((await fetch(`${base}/internal/bucket-announcements/run`, { method: "POST" })).status, 401);
  const response = await fetch(`${base}/internal/bucket-announcements/status`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    ready: true, enabled: true, lastRun: null, ownerShippingProfilePresent: false,
    sources: ["disneyparksblog.com", "disneyfoodblog.com", "wdwnt.com", "mickeyviews.com"],
  });
});

test("dry-run test email is forwarded only with dryRun true", async () => {
  const response = await fetch(`${base}/internal/bucket-announcements/run`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ dryRun: true, testEmail: "owner@example.com" }),
  });
  assert.equal(response.status, 200);
  assert.deepEqual(receivedRunOptions, { dryRun: true, testEmail: "owner@example.com" });

  const invalid = await fetch(`${base}/internal/bucket-announcements/run`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ testEmail: "owner@example.com" }),
  });
  assert.equal(invalid.status, 400);
});
