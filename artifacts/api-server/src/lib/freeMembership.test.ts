import assert from "node:assert/strict";
import { mock, test } from "node:test";

let profile: Record<string, unknown> | undefined;
mock.module("@workspace/db", { namedExports: {
  collectorProfilesTable: { id: "id", groupConfirmed: "groupConfirmed" },
  db: { select: () => ({ from: () => ({ where: async () => profile ? [profile] : [] }) }) },
} });
mock.module("drizzle-orm", { namedExports: { eq: () => null } });
mock.module("./collectorAccess", { namedExports: { currentUserId: () => "fixture" } });
const { hasCompletedCollectorProfile, collectorProfileAccess } = await import("./collectorProfileAccess");

test("historical payment and expiry flags never determine member access", async () => {
  for (const memberNumber of [1, 49, 50, 51, 1000]) {
    for (const freeAccessUntil of [null, new Date("2020-01-01"), new Date("2100-01-01")]) {
      profile = { id: "fixture", memberNumber, freeAccessUntil, groupConfirmed: true };
      assert.equal(await hasCompletedCollectorProfile("fixture"), true);
    }
  }
});
test("profile/group gate still rejects incomplete profiles and permits completed profiles", async () => {
  let status = 0, next = 0;
  const req = { path: "/collectors/buckets" };
  const res = { headersSent: false, setHeader() {}, status(n: number) { status = n; return this; }, json() {} };
  profile = { id: "fixture", groupConfirmed: false };
  await collectorProfileAccess(req as never, res as never, () => { next++; });
  assert.equal(status, 403);
  assert.equal(next, 0);
  profile = { id: "fixture", memberNumber: 51, groupConfirmed: true };
  await collectorProfileAccess(req as never, res as never, () => { next++; });
  assert.equal(next, 1);
});
