import assert from "node:assert/strict";
import { once } from "node:events";
import { after, mock, test } from "node:test";
import express from "express";
import { pool } from "@workspace/db";
import type { AccountDeletionReceipt, AccountDeletionRequest } from "@workspace/api-zod";

const client = await pool.connect();
await client.query(`CREATE TEMP TABLE account_deletion_requests
  (LIKE public.account_deletion_requests INCLUDING ALL)`);
const sqlPool = {
  query: client.query.bind(client),
  connect: async () => ({ query: client.query.bind(client), release: () => {} }),
};
mock.module("@workspace/db", { namedExports: { pool: sqlPool } });
mock.module(new URL("../lib/collectorAccess.ts", import.meta.url).href, {
  namedExports: {
    currentUserId: (req: express.Request) => req.get("x-test-user") ?? null,
    getAdminEmail: async (req: express.Request) =>
      req.get("x-test-user") === "fixture-owner" ? "owner@example.invalid" : null,
  },
});
const { default: router } = await import("./accountDeletion");
const app = express();
app.use(express.json());
app.use((req, _res, next) => {
  Object.assign(req, { log: { error: () => {} } }); next();
});
app.use(router);
const server = app.listen(0, "127.0.0.1");
await once(server, "listening");
const address = server.address();
assert.ok(address && typeof address !== "string");
const root = `http://127.0.0.1:${address.port}`;
after(async () => { server.close(); client.release(); await pool.end(); mock.restoreAll(); });

async function request<T = { error?: string }>(path: string, method = "GET", user?: string, body?: unknown, origin?: string) {
  const response = await fetch(root + path, {
    method, headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(user ? { "x-test-user": user } : {}), ...(origin ? { origin } : {}),
    }, body: body ? JSON.stringify(body) : undefined,
  });
  return { status: response.status, body: await response.json() as T, cache: response.headers.get("cache-control") };
}

test("deletion requests persist privately, verify identity before manual completion, and never delete accounts", async () => {
  const path = "/account-deletion/requests";
  assert.equal((await request(path, "POST", undefined, { email: "bad", confirmed: true })).status, 400);
  assert.equal((await request(path, "POST", undefined, { email: "person@example.invalid", confirmed: false })).status, 400);
  assert.equal((await request(path, "POST", undefined, { email: "person@example.invalid", confirmed: true }, "https://evil.invalid")).status, 403);

  const publicInput = { email: "Public@Example.invalid", confirmed: true, note: "Please remove my account." };
  const publicReceipt = await request<AccountDeletionReceipt & { id?: string }>(path, "POST", undefined, publicInput);
  assert.equal(publicReceipt.status, 202);
  assert.match(publicReceipt.body.message, /has not been deleted/);
  assert.equal(publicReceipt.body.id, undefined, "anonymous receipt reveals no account/request identifier");
  assert.match(publicReceipt.cache!, /no-store/);
  assert.equal((await request(path, "POST", undefined, publicInput)).status, 202);
  let { rows } = await client.query("SELECT * FROM account_deletion_requests");
  assert.equal(rows.length, 1, "duplicate public requests do not flood the queue");
  assert.equal(rows[0].email, "public@example.invalid");
  assert.equal(rows[0].member_id, null);
  assert.equal(rows[0].identity_verified, false);
  const publicRow = rows[0];

  assert.equal((await request("/account-deletion/mine")).status, 401);
  assert.equal((await request("/account-deletion/admin/requests")).status, 401);
  assert.equal((await request("/account-deletion/admin/requests", "GET", "someone-else")).status, 403);
  assert.deepEqual((await request("/account-deletion/mine", "GET", "someone-else")).body, []);

  const signed = await request(path, "POST", "fixture-member", {
    email: "contact@example.invalid", confirmed: true, memberId: "victim-id",
  });
  assert.equal(signed.status, 202);
  const mine = (await request<AccountDeletionRequest[]>("/account-deletion/mine", "GET", "fixture-member")).body;
  assert.equal(mine.length, 1);
  assert.equal(mine[0].memberId, "fixture-member", "server owns identity, not submitted email or ID");
  assert.equal(mine[0].identityVerified, true);
  assert.equal(mine[0].source, "account");
  assert.deepEqual((await request("/account-deletion/mine", "GET", "victim-id")).body, []);
  const queue = await request<AccountDeletionRequest[]>("/account-deletion/admin/requests", "GET", "fixture-owner");
  assert.equal(queue.body.length, 2);

  const reviewPath = `/account-deletion/admin/requests/${publicRow.id}`;
  const revision = publicRow.updated_at.toISOString();
  const review = {
    status: "completed", identityVerified: false, fulfillmentConfirmed: true,
    reviewNote: "Completed required manual cleanup and retention review.", expectedUpdatedAt: revision,
  };
  assert.equal((await request(reviewPath, "PATCH", "fixture-member", review)).status, 403);
  assert.equal((await request(reviewPath, "PATCH", "fixture-owner", review)).status, 400);
  assert.equal((await request(reviewPath, "PATCH", "fixture-owner", { ...review, identityVerified: true, fulfillmentConfirmed: false })).status, 400);
  assert.equal((await request(reviewPath, "PATCH", "fixture-owner", { ...review, identityVerified: true, reviewNote: "done" })).status, 400);
  const opened = await request<AccountDeletionRequest>(reviewPath, "PATCH", "fixture-owner", { ...review, status: "in_review" });
  assert.equal(opened.status, 200);
  assert.equal((await request(reviewPath, "PATCH", "fixture-owner", { ...review, identityVerified: true })).status, 409);
  const completed = await request<AccountDeletionRequest>(reviewPath, "PATCH", "fixture-owner", {
    ...review, identityVerified: true, expectedUpdatedAt: opened.body.updatedAt,
  });
  assert.equal(completed.status, 200);
  assert.equal(completed.body.status, "completed");
  assert.equal((await request(reviewPath, "PATCH", "fixture-owner", {
    ...review, status: "in_review", expectedUpdatedAt: completed.body.updatedAt,
  })).status, 409);

  // Only this TEMP queue was modified. No profile/order/auth deletion API is called.
  const { rows: remaining } = await client.query("SELECT member_id,status FROM account_deletion_requests WHERE member_id=$1", ["fixture-member"]);
  assert.equal(remaining[0].status, "received");
});

test("public rate limiting never silently discards a request or blocks authenticated ownership", async () => {
  await client.query(`INSERT INTO account_deletion_requests(id,email,source,status)
    SELECT 'email-limit-fixture-'||n,'limited@example.invalid','public','completed'
    FROM generate_series(1,5) n`);
  const publicResult = await request("/account-deletion/requests", "POST", undefined, {
    email: "limited@example.invalid", confirmed: true,
  });
  assert.equal(publicResult.status, 429);
  const signedResult = await request("/account-deletion/requests", "POST", "rate-fixture-member", {
    email: "limited@example.invalid", confirmed: true,
  });
  assert.equal(signedResult.status, 202);
  assert.equal((await request<AccountDeletionRequest[]>("/account-deletion/mine", "GET", "rate-fixture-member")).body.length, 1);
});

test("queue capacity is durable and does not disclose whether an account exists", async () => {
  const { rows: [{ total }] } = await client.query("SELECT count(*)::int AS total FROM account_deletion_requests");
  await client.query(`INSERT INTO account_deletion_requests(id,email,source)
    SELECT 'rate-fixture-'||n,'fixture-'||n||'@example.invalid','public' FROM generate_series(1,$1) n`, [500 - total]);
  const full = await request("/account-deletion/requests", "POST", undefined, { email: "another@example.invalid", confirmed: true });
  assert.equal(full.status, 429);
  assert.equal((await client.query("SELECT count(*)::int AS total FROM account_deletion_requests")).rows[0].total, 500);
});
