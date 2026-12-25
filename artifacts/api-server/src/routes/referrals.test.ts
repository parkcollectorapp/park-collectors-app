import assert from "node:assert/strict";
import { once } from "node:events";
import { after, mock, test } from "node:test";
import express, { type Request } from "express";

const profiles = new Map([
  ["member-a", { id: "member-a", name: "Alex Collector" }],
  ["member-b", { id: "member-b", name: "Sam Collector" }],
  ["referred-a", { id: "referred-a", name: "New Member A" }],
  ["referred-b", { id: "referred-b", name: "New Member B" }],
]);
const codes = new Map([["member-a", "ALEX-4K7Q"]]);
const myReferrals = [
  { name: "New Member A", joined_at: new Date("2026-01-02T00:00:00.000Z") },
  { name: "New Member B", joined_at: new Date("2026-01-01T00:00:00.000Z") },
];
const adminRows = [
  {
    referrer_id: "member-a", referrer_name: "Alex Collector", code: "ALEX-4K7Q",
    referral_count: 2, referred_name: "New Member A",
    joined_at: new Date("2026-01-02T00:00:00.000Z"), latest_referral_at: new Date("2026-01-02T00:00:00.000Z"),
  },
  {
    referrer_id: "member-a", referrer_name: "Alex Collector", code: "ALEX-4K7Q",
    referral_count: 2, referred_name: "New Member B",
    joined_at: new Date("2026-01-01T00:00:00.000Z"), latest_referral_at: new Date("2026-01-02T00:00:00.000Z"),
  },
  {
    referrer_id: "member-b", referrer_name: "Sam Collector", code: "SAM-8F3P",
    referral_count: 1, referred_name: "Member C",
    joined_at: new Date("2026-01-03T00:00:00.000Z"), latest_referral_at: new Date("2026-01-03T00:00:00.000Z"),
  },
];

function result<T>(rows: T[]) {
  return { rows, rowCount: rows.length };
}

const fakeClient = {
  async query(query: string, values: unknown[] = []) {
    if (query === "BEGIN" || query === "COMMIT" || query === "ROLLBACK") return result([]);
    if (query.startsWith("SELECT id,name FROM collector_profiles")) {
      const profile = profiles.get(String(values[0]));
      return result(profile ? [profile] : []);
    }
    if (query.startsWith("SELECT code FROM referral_codes")) {
      const code = codes.get(String(values[0]));
      return result(code ? [{ code }] : []);
    }
    if (query.includes("INSERT INTO referral_codes")) {
      const [memberId, code] = values.map(String);
      codes.set(memberId, code);
      return result([{ code }]);
    }
    if (query.includes("FROM member_referrals r")) return result(myReferrals);
    throw new Error(`Unexpected member referral query: ${query}`);
  },
  release() {},
};
const fakePool = {
  connect: async () => fakeClient,
  async query(query: string) {
    if (query.includes("FROM member_referrals r")) return result(adminRows);
    throw new Error(`Unexpected admin referral query: ${query}`);
  },
};
mock.module("@workspace/db", { namedExports: { pool: fakePool } });
mock.module(new URL("../lib/collectorAccess.ts", import.meta.url).href, {
  namedExports: {
    currentUserId: (req: Request) => req.get("x-fixture-user") ?? null,
    getAdminEmail: async (req: Request) => req.get("x-fixture-user") === "owner" ? "owner@example.invalid" : null,
  },
});

const router = (await import("./referrals")).default;
const app = express();
app.use(router);
const server = app.listen(0, "127.0.0.1");
await once(server, "listening");
const baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}`;

after(async () => {
  await new Promise<void>(resolve => server.close(() => resolve()));
  mock.restoreAll();
});

test("member referrals endpoint requires authentication", async () => {
  const response = await fetch(`${baseUrl}/collectors/me/referrals`);
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "Sign in is required." });
});

test("member referrals returns the caller's code, share link, count and newest-first list", async () => {
  const response = await fetch(`${baseUrl}/collectors/me/referrals`, {
    headers: { "x-fixture-user": "member-a" },
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    code: "ALEX-4K7Q",
    shareLink: "https://buckets.herewegovacations.com/?ref=ALEX-4K7Q",
    referralCount: 2,
    referrals: [
      { name: "New Member A", joinedAt: "2026-01-02T00:00:00.000Z" },
      { name: "New Member B", joinedAt: "2026-01-01T00:00:00.000Z" },
    ],
  });
});

test("member referrals creates a code on demand for an older profile without one", async () => {
  const response = await fetch(`${baseUrl}/collectors/me/referrals`, {
    headers: { "x-fixture-user": "member-b" },
  });
  assert.equal(response.status, 200);
  const body = await response.json() as { code: string; shareLink: string; referralCount: number };
  assert.match(body.code, /^SAM-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}$/);
  assert.equal(body.shareLink, `https://buckets.herewegovacations.com/?ref=${body.code}`);
  assert.equal(body.referralCount, 2);
});

test("non-admin owner referrals request returns the owner-access error", async () => {
  const response = await fetch(`${baseUrl}/collectors/admin/referrals`, {
    headers: { "x-fixture-user": "member-a" },
  });
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: "Owner access is required." });
});

test("admin owner referrals are grouped and ordered by referral count", async () => {
  const response = await fetch(`${baseUrl}/collectors/admin/referrals`, {
    headers: { "x-fixture-user": "owner" },
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), [
    {
      referrerId: "member-a", referrerName: "Alex Collector", code: "ALEX-4K7Q", referralCount: 2,
      referrals: [
        { name: "New Member A", joinedAt: "2026-01-02T00:00:00.000Z" },
        { name: "New Member B", joinedAt: "2026-01-01T00:00:00.000Z" },
      ],
    },
    {
      referrerId: "member-b", referrerName: "Sam Collector", code: "SAM-8F3P", referralCount: 1,
      referrals: [{ name: "Member C", joinedAt: "2026-01-03T00:00:00.000Z" }],
    },
  ]);
});
