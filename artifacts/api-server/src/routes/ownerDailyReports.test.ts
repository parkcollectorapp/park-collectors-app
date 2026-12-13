import assert from "node:assert/strict";
import { after, mock, test } from "node:test";
import express from "express";
import { once } from "node:events";

const token = "fixture-daily-report-scheduler-token-long-enough";
let calls = 0;
const oldToken = process.env.RELEASE_RESEARCH_TOKEN;
const oldRecipient = process.env.POPCORN_ADMIN_EMAIL;
const oldSender = process.env.POPCORN_RELEASES_FROM;
process.env.RELEASE_RESEARCH_TOKEN = token;
process.env.POPCORN_ADMIN_EMAIL = "owner@example.invalid";
process.env.POPCORN_RELEASES_FROM = "reports@example.invalid";

mock.module(new URL("../lib/releaseResearch.ts", import.meta.url).href, {
  namedExports: {
    researchTokenMatches: (header: unknown) => header === `Bearer ${token}`,
  },
});
mock.module(new URL("../lib/ownerDailyReports.ts", import.meta.url).href, {
  namedExports: {
    runOwnerDailyReports: async () => {
      calls++;
      return {
        day: "2026-12-11",
        timezone: "America/New_York",
        reports: { signups: "sent", sales: "sent" },
      };
    },
  },
});

const router = (await import("./ownerDailyReports")).default;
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
  if (oldRecipient === undefined) delete process.env.POPCORN_ADMIN_EMAIL;
  else process.env.POPCORN_ADMIN_EMAIL = oldRecipient;
  if (oldSender === undefined) delete process.env.POPCORN_RELEASES_FROM;
  else process.env.POPCORN_RELEASES_FROM = oldSender;
  mock.restoreAll();
});

test("only an authorized scheduled caller can check or run the reports", async () => {
  const before = calls;
  assert.equal((await fetch(`${base}/internal/owner-daily-reports/status`)).status, 401);
  assert.equal((await fetch(`${base}/internal/owner-daily-reports/run`, {
    method: "POST",
    headers: { Authorization: "Bearer invalid" },
  })).status, 401);
  assert.equal(calls, before);

  const headers = { Authorization: `Bearer ${token}` };
  const status = await fetch(`${base}/internal/owner-daily-reports/status`, { headers });
  assert.equal(status.status, 200);
  assert.deepEqual(await status.json(), { ready: true });
  const run = await fetch(`${base}/internal/owner-daily-reports/run`, { method: "POST", headers });
  assert.equal(run.status, 200);
  const body = await run.json() as { reports: { sales: string } };
  assert.equal(body.reports.sales, "sent");
  assert.equal(calls, before + 1);
});
