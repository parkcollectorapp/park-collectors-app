import assert from "node:assert/strict";
import { once } from "node:events";
import { after, mock, test } from "node:test";
import express from "express";
import { GetOwnerSalesReportResponse } from "@workspace/api-zod";

let queryCount = 0;
mock.module("@workspace/db", { namedExports: {
  pool: { query: async () => { queryCount++; return { rows: [] }; } },
} });
mock.module(new URL("../lib/collectorAccess.ts", import.meta.url).href, { namedExports: {
  currentUserId: (req: express.Request) => req.get("x-fixture-user") ?? null,
  getAdminEmail: async (req: express.Request) => req.get("x-fixture-user") === "owner" ? "owner@example.invalid" : null,
} });
mock.module(new URL("../stripeClient.ts", import.meta.url).href, { namedExports: {
  getStripeClient: () => ({
    prices: { retrieve: async () => ({ livemode: false }) },
    invoices: { list: async function* () {
      yield { id: "in_fixture", currency: "usd", status: "paid", amount_paid: 499,
        status_transitions: { paid_at: Date.parse("2026-03-01T00:00:00Z") / 1000 },
        lines: { data: [{ pricing: { price_details: { price: process.env.STRIPE_PRICE_ID } } }], has_more: false } };
    } },
  }),
} });
after(() => mock.restoreAll());

test("owner-only report rejects guests/nonowners before financial reads and validates year", async () => {
  const router = (await import("./ownerSales")).default;
  const app = express();
  app.use(router);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const address = server.address() as { port: number };
    const request = (path: string, user?: string) => fetch(`http://127.0.0.1:${address.port}${path}`, {
      headers: user ? { "x-fixture-user": user } : {},
    });
    assert.equal((await request("/collectors/admin/sales-report?year=2026")).status, 401);
    assert.equal((await request("/collectors/admin/sales-report?year=2026", "member")).status, 403);
    assert.equal((await request("/collectors/admin/sales-report?year=invalid", "owner")).status, 400);
    assert.equal(queryCount, 0);
    const response = await request("/collectors/admin/sales-report?year=2026", "owner");
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    const report = GetOwnerSalesReportResponse.parse(await response.json());
    assert.equal(report.months.length, 12);
    assert.equal(report.timezone, "UTC");
    if (process.env.STRIPE_SECRET_KEY && process.env.STRIPE_PRICE_ID) {
      assert.equal(report.membershipAvailable, true);
      assert.equal(report.stripeMode, "test");
      assert.equal(report.months[2].membershipCollectedCents, 499);
    } else {
      assert.equal(report.membershipAvailable, false);
    }
  } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
});
