import assert from "node:assert/strict";
import { test } from "node:test";
import { run } from "./worker.mjs";

const token = "test-token-that-is-long-enough-for-a-local-fixture";

test("requires a strong scheduler token and HTTPS app origin", async () => {
  await assert.rejects(run({ env: {} }), /RELEASE_RESEARCH_TOKEN/);
  await assert.rejects(run({ env: { RELEASE_RESEARCH_TOKEN: token, PARK_COLLECTORS_APP_URL: "http://example.com" } }), /HTTPS origin/);
});

test("checks the endpoint without sending reports", async () => {
  let request;
  const result = await run({
    check: true,
    env: { RELEASE_RESEARCH_TOKEN: token, PARK_COLLECTORS_APP_URL: "https://example.com" },
    fetchImpl: async (url, options) => {
      request = { url, options };
      return Response.json({ ready: true });
    },
    log: () => {},
  });
  assert.equal(result.ready, true);
  assert.equal(request.url, "https://example.com/api/internal/owner-daily-reports/status");
  assert.equal(request.options.method, "GET");
});

test("accepts completed separate email reports and logs only the report date", async () => {
  let request;
  const lines = [];
  const result = await run({
    env: { RELEASE_RESEARCH_TOKEN: token, PARK_COLLECTORS_APP_URL: "https://example.com" },
    fetchImpl: async (url, options) => {
      request = { url, options };
      return Response.json({
        day: "2026-12-11", timezone: "America/New_York",
        reports: { signups: "sent", sales: "already_sent" },
      });
    },
    log: line => lines.push(line),
  });
  assert.equal(result.day, "2026-12-11");
  assert.equal(request.url, "https://example.com/api/internal/owner-daily-reports/run");
  assert.equal(request.options.method, "POST");
  assert.deepEqual(lines, ["Owner daily reports completed for 2026-12-11 (America/New_York)."]);
});

test("retries an incomplete response and fails explicitly if it remains incomplete", async () => {
  let calls = 0;
  await assert.rejects(run({
    env: { RELEASE_RESEARCH_TOKEN: token, PARK_COLLECTORS_APP_URL: "https://example.com" },
    fetchImpl: async () => {
      calls++;
      return Response.json({ day: "2026-12-11", timezone: "America/New_York", reports: { signups: "sent", sales: "in_progress" } });
    },
    log: () => {},
  }), /did not finish/);
  assert.equal(calls, 3);
});
