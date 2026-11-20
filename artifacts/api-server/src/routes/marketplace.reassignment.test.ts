import assert from "node:assert/strict";
import { once } from "node:events";
import { after, mock, test } from "node:test";
import { createServer } from "node:http";
import express, { type Request } from "express";
import * as actualDb from "@workspace/db";

let orderReads = 0;
mock.module("@workspace/db", { namedExports: { ...actualDb, pool: {
  connect: async () => ({ query: async () => ({ rows: [] }), release: () => {} }),
  query: async (query: string, params: unknown[] = []) => {
    if (query.includes("SELECT id,email,group_confirmed FROM collector_profiles WHERE id=$1")) {
      return { rows: params[0] === "missing" ? [] : [{ id: params[0], email: `${params[0]}@example.invalid`, group_confirmed: true }] };
    }
    if (query.includes("FROM marketplace_orders o")) {
      orderReads++;
      return { rows: [{
        id: "10000000-0000-4000-8000-000000000021", buyer_id: "buyer", seller_id: "seller",
        seller_account_id: "acct-seller", bucket_name: "Fixture bucket", state: "paid",
        paid_at: new Date(), shipped_at: null, delivered_at: null, released_at: null,
        transfer_id: null, refund_id: null, charge_id: "ch_fixture", gross_cents: 10000,
        carrier: null, tracking_number: null, label_state: null, label_purchased_at: null,
        payout_net_cents: null, delivery_issue_open: false, payout_allocations_exist: false,
      }] };
    }
    if (query.includes("SELECT name FROM collector_profiles WHERE id=$1")) return { rows: [{ name: "Current seller" }] };
    if (query.includes("JOIN seller_payout_accounts")) return { rows: [{ id: "next-seller", name: "Mitch" }] };
    return { rows: [] };
  },
} } });
mock.module(new URL("../lib/collectorAccess.ts", import.meta.url).href, { namedExports: {
  currentUserId: (req: Request) => req.get("x-test-user") ?? null,
  isAdminEmail: (email: string) => email === "owner@example.invalid",
} });
mock.module(new URL("../lib/collectorProfileAccess.ts", import.meta.url).href, { namedExports: {
  hasCompletedCollectorProfile: async () => true,
} });
mock.module(new URL("../stripeClient.ts", import.meta.url).href, { namedExports: {
  stripeReady: () => false,
  getStripeClient: () => { throw new Error("Stripe should not be called by this read-only route test."); },
} });
after(() => mock.restoreAll());

test("only the two approved owner accounts can load seller reassignment choices", async () => {
  const { default: routes } = await import("./marketplace");
  const app = express();
  app.use(express.json());
  app.use("/api", routes);
  const server = createServer(app);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const path = "/api/collectors/marketplace/orders/10000000-0000-4000-8000-000000000021/reassignment-options";
  const request = (user?: string) => fetch(`http://127.0.0.1:${address.port}${path}`, {
    headers: user ? { "x-test-user": user } : {},
  });
  try {
    assert.equal((await request()).status, 401);
    assert.equal((await request("member")).status, 403);
    assert.equal(orderReads, 0, "non-owners must be rejected before order data is queried");
    const response = await request("owner");
    assert.equal(response.status, 200);
    const options = await response.json() as { currentSellerName: string; candidates: Array<{ name: string }> };
    assert.equal(options.currentSellerName, "Current seller");
    assert.deepEqual(options.candidates, [{ id: "next-seller", name: "Mitch" }]);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close(error => error ? reject(error) : resolve());
      server.closeAllConnections();
    });
  }
});
