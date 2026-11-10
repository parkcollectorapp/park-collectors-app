import assert from "node:assert/strict";
import { once } from "node:events";
import { after, beforeEach, mock, test } from "node:test";
import express from "express";
import { pool } from "@workspace/db";
import type { ReviewerTicket } from "@workspace/api-zod";

// Synthetic credentials exist only in this isolated test process, never in app config.
const email = "play-review-fixture@example.invalid";
const password = "Fixture-Only-Review-Password-67291!";
const client = await pool.connect();
await client.query("CREATE TEMP TABLE reviewer_login_limits (LIKE public.reviewer_login_limits INCLUDING ALL)");
await client.query("CREATE TEMP TABLE collector_profiles(id text PRIMARY KEY,email text,group_confirmed boolean)");
mock.module("@workspace/db", { namedExports: { pool: {
  query: client.query.bind(client),
  connect: async () => ({ query: client.query.bind(client), release: () => {} }),
} } });

const makeUser = () => ({
  id: "user_review_fixture", banned: false, locked: false, twoFactorEnabled: false,
  emailAddresses: [{ emailAddress: email, verification: { status: "verified" } }],
});
let fixtureUser = makeUser();
let hasTerms = true;
let matchingUsers = 1;
let tokenCalls: Array<{ userId: string; expiresInSeconds: number }> = [];
let lookupCalls: unknown[] = [];
let providerFails = false;
mock.module("@clerk/express", { namedExports: { clerkClient: {
  users: { getUserList: async (params: unknown) => {
    lookupCalls.push(params);
    return { totalCount: matchingUsers, data: matchingUsers ? [fixtureUser] : [] };
  } },
  signInTokens: { createSignInToken: async (params: { userId: string; expiresInSeconds: number }) => {
    tokenCalls.push(params);
    if (providerFails) throw new Error("Provider error with fixture-only sensitive context");
    return { token: "synthetic-single-use-ticket", userId: params.userId };
  } },
} } });
mock.module(new URL("../lib/collectorAccess.ts", import.meta.url).href, {
  namedExports: {
    currentUserId: (req: express.Request) => req.get("x-fixture-user") ?? null,
    isAdminEmail: (value: string) => value.trim().toLowerCase() === "owner@example.invalid",
  },
});
mock.module(new URL("../lib/memberTerms.ts", import.meta.url).href, {
  namedExports: { hasAcceptedCurrentTerms: async () => hasTerms },
});
const { default: router } = await import("./reviewerAccess");
const { validReviewerCredentials } = await import("../lib/reviewerAccess");
const app = express();
app.use(express.json());
const logMessages: unknown[] = [];
app.use((req, _res, next) => {
  Object.assign(req, { log: { error: (...args: unknown[]) => logMessages.push(args) } }); next();
});
app.use(router);
const server = app.listen(0, "127.0.0.1");
await once(server, "listening");
const address = server.address();
assert.ok(address && typeof address !== "string");
const url = `http://127.0.0.1:${address.port}/review-access/session`;
after(async () => { server.close(); client.release(); await pool.end(); mock.restoreAll(); });
beforeEach(async () => {
  process.env.PLAY_REVIEW_EMAIL = email;
  process.env.PLAY_REVIEW_PASSWORD = password;
  fixtureUser = makeUser(); hasTerms = true; matchingUsers = 1;
  tokenCalls = []; lookupCalls = []; providerFails = false; logMessages.length = 0;
  await client.query("TRUNCATE reviewer_login_limits,collector_profiles");
  await client.query("INSERT INTO collector_profiles VALUES($1,$2,true)", [fixtureUser.id, email]);
});
async function request<T = { error: string }>(
  body: unknown = { email, password }, headers: Record<string, string> = {},
) {
  const response = await fetch(url, {
    method: "POST", headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() as T, headers: response.headers };
}

test("issues a 60-second ticket for only the configured, ready non-owner", async () => {
  const result = await request<ReviewerTicket>({ email: email.toUpperCase(), password, userId: "attacker-selected-user" });
  assert.equal(result.status, 200);
  assert.equal(result.body.ticket, "synthetic-single-use-ticket");
  assert.equal(result.body.reviewerUserId, fixtureUser.id);
  assert.equal(result.body.expiresInSeconds, 60);
  assert.deepEqual(tokenCalls, [{ userId: fixtureUser.id, expiresInSeconds: 60 }]);
  assert.deepEqual(lookupCalls, [{ emailAddress: [email], limit: 2 }]);
  assert.match(result.headers.get("cache-control")!, /no-store/);
  assert.equal(result.headers.get("referrer-policy"), "no-referrer");
  assert.deepEqual(logMessages, [], "never log successful credentials or tickets");
});

test("wrong email or password never looks up or mints a session", async () => {
  assert.equal((await request({ email: "another@example.invalid", password })).status, 401);
  assert.equal((await request({ email, password: password + "wrong" })).status, 401);
  assert.deepEqual(lookupCalls, []);
  assert.deepEqual(tokenCalls, []);
});

test("configuration fails closed if missing, weak, or an owner email", async () => {
  delete process.env.PLAY_REVIEW_PASSWORD;
  assert.equal((await request()).status, 503);
  process.env.PLAY_REVIEW_PASSWORD = "x".repeat(30);
  assert.equal((await request()).status, 503);
  process.env.PLAY_REVIEW_PASSWORD = password;
  process.env.PLAY_REVIEW_EMAIL = "owner@example.invalid";
  assert.equal((await request()).status, 503);
  assert.equal(tokenCalls.length, 0);
});

test("rejects cross-origin login, malformed inputs, and silent account switching", async () => {
  assert.equal((await request(undefined, { origin: "https://attacker.invalid" })).status, 403);
  assert.equal((await request(undefined, {
    origin: "https://attacker.invalid", "x-forwarded-host": "attacker.invalid", "sec-fetch-site": "cross-site",
  })).status, 403);
  assert.equal((await request({ email: "bad", password })).status, 400);
  assert.equal((await request({ email, password: "short" })).status, 400);
  assert.equal((await request({ email, password: "x".repeat(129) })).status, 400);
  assert.equal((await request(undefined, { "x-fixture-user": "current-member" })).status, 409);
  assert.equal(tokenCalls.length, 0);
});

test("rejects unresolved, unverified, blocked, MFA-enabled, or owner-linked identities", async () => {
  matchingUsers = 0;
  assert.equal((await request()).status, 503);
  matchingUsers = 2;
  assert.equal((await request()).status, 503);
  matchingUsers = 1;
  fixtureUser.emailAddresses[0].verification.status = "unverified";
  assert.equal((await request()).status, 503);
  fixtureUser = makeUser(); fixtureUser.banned = true;
  assert.equal((await request()).status, 503);
  fixtureUser = makeUser(); fixtureUser.locked = true;
  assert.equal((await request()).status, 503);
  fixtureUser = makeUser(); fixtureUser.twoFactorEnabled = true;
  assert.equal((await request()).status, 503);
  fixtureUser = makeUser();
  fixtureUser.emailAddresses.push({ emailAddress: "owner@example.invalid", verification: { status: "verified" } });
  assert.equal((await request()).status, 503);
  assert.equal(tokenCalls.length, 0);
});

test("does not create a missing profile, confirm membership, or accept terms", async () => {
  await client.query("DELETE FROM collector_profiles");
  assert.equal((await request()).status, 503);
  assert.equal((await client.query("SELECT * FROM collector_profiles")).rowCount, 0);
  await client.query("INSERT INTO collector_profiles VALUES($1,$2,false)", [fixtureUser.id, email]);
  assert.equal((await request()).status, 503);
  await client.query("UPDATE collector_profiles SET group_confirmed=true");
  hasTerms = false;
  assert.equal((await request()).status, 503);
  hasTerms = true;
  await client.query("UPDATE collector_profiles SET email='owner@example.invalid'");
  assert.equal((await request()).status, 503);
  assert.equal(tokenCalls.length, 0);
});

test("persistent limits cannot be evaded by spoofing forwarding headers", async () => {
  for (let n = 0; n < 20; n++) {
    assert.equal((await request({ email: "wrong@example.invalid", password }, { "x-forwarded-for": `192.0.2.${n}` })).status, 401);
  }
  const denied = await request();
  assert.equal(denied.status, 429);
  assert.equal(denied.headers.get("retry-after"), "900");
  assert.equal(tokenCalls.length, 0);
  const keys = (await client.query("SELECT key FROM reviewer_login_limits")).rows.map(r => r.key);
  assert.equal(keys.length, 2, "one global and one HMAC network bucket");
  assert.ok(keys.every(key => !key.includes(email) && !key.includes("127.0.0.1") && !key.includes(password)));
  await client.query("UPDATE reviewer_login_limits SET window_started_at=now()-interval '16 minutes'");
  assert.equal((await request()).status, 200);
});

test("provider failures expose no sensitive error details or ticket", async () => {
  providerFails = true;
  const failed = await request();
  assert.equal(failed.status, 503);
  assert.match(failed.body.error, /unavailable/);
  assert.ok(!JSON.stringify(failed.body).includes("sensitive"));
  const logged = JSON.stringify(logMessages);
  assert.ok(!logged.includes(password) && !logged.includes(email) && !logged.includes("Provider error"));
});

test("credential comparisons normalize only email, not the password", async () => {
  assert.equal(await validReviewerCredentials({ email: ` ${email.toUpperCase()} `, password }, { email, password }), true);
  assert.equal(await validReviewerCredentials({ email, password: ` ${password}` }, { email, password }), false);
});
