import assert from "node:assert/strict";
import test from "node:test";
import { run } from "./worker.mjs";

const token = "fixture-marketplace-payout-scheduler-token-long-enough";
const env = { RELEASE_RESEARCH_TOKEN: token, PARK_COLLECTORS_APP_URL: "https://buckets.example.com" };

test("checks the published endpoint without releasing funds", async () => {
  let request;
  const data = await run({
    env, check: true, log: () => {},
    fetchImpl: async (url, options) => {
      request = { url, options };
      return new Response(JSON.stringify({ ready: true }));
    },
  });
  assert.equal(request.url, "https://buckets.example.com/api/internal/marketplace-auto-release/status");
  assert.equal(request.options.method, "GET");
  assert.equal(request.options.headers.Authorization, `Bearer ${token}`);
  assert.deepEqual(data, { ready: true });
});

test("runs automatic releases and reports per-order failures for the next interval", async () => {
  let request;
  const lines = [];
  const result = await run({
    env, log: message => lines.push(message),
    fetchImpl: async (url, options) => {
      request = { url, options };
      return new Response(JSON.stringify({ eligible: 5, released: 3, failed: 2 }));
    },
  });
  assert.equal(request.url, "https://buckets.example.com/api/internal/marketplace-auto-release/run");
  assert.equal(request.options.method, "POST");
  assert.deepEqual(result, { eligible: 5, released: 3, failed: 2 });
  assert.match(lines[0], /3 released from 5 eligible; 2 failed/);
});

test("rejects a non-HTTPS published app origin", async () => {
  await assert.rejects(run({
    env: { ...env, PARK_COLLECTORS_APP_URL: "http://buckets.example.com" },
    fetchImpl: async () => { throw new Error("must not call"); },
  }), /HTTPS origin/);
});
