import assert from "node:assert/strict";
import { once } from "node:events";
import { after, mock, test } from "node:test";
import express from "express";
import { GetMemberUsageReportResponse } from "@workspace/api-zod";

let reads = 0;
mock.module("@workspace/db", { namedExports: {
  pool: {
    query: async (query: string) => {
      reads++;
      if (query.includes("FROM member_activity_weeks")) return { rows: [{
        member_id: "member-1", name: "Sample Collector", week_start: "2026-03-02",
        sign_ins: 2, active_seconds: 3600,
      }] };
      if (query.includes("FROM member_feature_visits")) return { rows: [{
        member_id: "member-1", name: "Sample Collector", week_start: "2026-03-02",
        feature: "marketplace", visits: 3,
      }] };
      throw new Error("Unexpected database query in usage-report test");
    },
  },
} });
mock.module(new URL("../lib/collectorAccess.ts", import.meta.url).href, { namedExports: {
  currentUserId: (req: express.Request) => req.get("x-fixture-user") ?? null,
  getAdminEmail: async (req: express.Request) =>
    req.get("x-fixture-user") === "owner" ? "owner@example.invalid" : null,
} });
after(() => mock.restoreAll());

test("member usage report is owner-only, validates period, and returns weekly summaries", async () => {
  const router = (await import("./memberUsage")).default;
  const app = express();
  app.use(router);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const address = server.address() as { port: number };
    const request = (query: string, user?: string) => fetch(
      `http://127.0.0.1:${address.port}/collectors/admin/usage-report${query}`,
      { headers: user ? { "x-fixture-user": user } : {} },
    );
    assert.equal((await request("?weeks=4")).status, 401);
    assert.equal((await request("?weeks=4", "member")).status, 403);
    assert.equal((await request("?weeks=8", "owner")).status, 400);
    assert.equal(reads, 0, "unauthorized and invalid requests do not query usage data");

    const response = await request("?weeks=4", "owner");
    assert.equal(response.status, 200, await response.clone().text());
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    const report = GetMemberUsageReportResponse.parse(await response.json());
    assert.equal(report.weeks, 4);
    assert.equal(report.members.length, 1);
    assert.equal(report.members[0].name, "Sample Collector");
    assert.equal(report.members[0].weeks[0].signIns, 2);
    assert.equal(report.members[0].weeks[0].activeSeconds, 3600);
    assert.deepEqual(report.members[0].weeks[0].features, [{ feature: "marketplace", visits: 3 }]);
    assert.deepEqual(report.featureTotals, [{ feature: "marketplace", visits: 3 }]);
    assert.equal(JSON.stringify(report).includes("@"), false, "report contains no email addresses");
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});
