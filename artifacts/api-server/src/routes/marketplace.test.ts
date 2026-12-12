import assert from "node:assert/strict";
import { once } from "node:events";
import { after, mock, test } from "node:test";
import { createServer } from "node:http";
import express, { type Request } from "express";
import * as actualDb from "@workspace/db";

const orderId = "10000000-0000-4000-8000-000000000001";
let stripeIsReady = false;
const storedOrder = {
  id: orderId, buyer_id: "buyer", buyer_name: "Buyer", seller_id: "seller", seller_name: "Seller",
  bucket_name: "Isolated fixture", state: "paid", item_cents: 10000, shipping_cents: 1000,
  gross_cents: 11000, fee_cents: 550, net_cents: 10450, created_at: new Date(),
  paid_at: new Date(), charge_id: "ch_fixture", released_at: null,
  manual_archived_at: null as Date | null, manual_archived_by: null as string | null,
  carrier: null, tracking_number: null, transfer_id: null, refund_id: null,
  delivered_at: null as Date | null, delivery_confirmed_by: null as string | null, buyer_email: null as string | null,
  shipping_details: { name: "Private recipient", address: { line1: "Private address" } },
};
mock.module("@workspace/db", { namedExports: { ...actualDb, pool: {
  connect: async () => ({
    query: async (sql: string, params: unknown[]) => {
      if (sql.includes("pg_try_advisory_lock")) return {rows:[{locked:true}]};
      if (sql.includes("SELECT id,carrier,tracking_number")) return { rows: params[2] || ["buyer", "seller"].includes(String(params[1])) ? [storedOrder] : [] };
      if (sql.includes("SELECT * FROM marketplace_orders")) return { rows: params[0] === orderId ? [storedOrder] : [] };
      if (sql.includes("FROM order_delivery_issues")) return { rows: [] };
      if (sql.includes("SET manual_archived_at=NULL")) {
        storedOrder.manual_archived_at = null; storedOrder.manual_archived_by = null; return { rows: [] };
      }
      if (sql.includes("SET manual_archived_at=coalesce")) {
        storedOrder.manual_archived_at ??= new Date(); storedOrder.manual_archived_by ??= String(params[1]); return { rows: [] };
      }
      return {rows:[]};
    },
    release: () => {},
  }),
  query: async (sql: string, params: unknown[]) => {
    if (sql.includes("FROM collector_profiles WHERE")) return { rows: params[0] === "missing" ? [] : [{ id: params[0], email: `${params[0]}@example.invalid`, group_confirmed: true }] };
    if (sql.includes("JOIN collector_profiles")) {
      const visibleToViewer = params[1] || ["buyer", "seller"].includes(String(params[0]));
      const orderIsHiddenUnpaid = storedOrder.state === "listed" && params[2] == null &&
        params[0] !== "seller" && !params[1];
      return { rows: visibleToViewer && !orderIsHiddenUnpaid ? [storedOrder] : [] };
    }
    if (sql.includes("SELECT id,carrier,tracking_number")) return { rows: params[2] || ["buyer", "seller"].includes(String(params[1])) ? [storedOrder] : [] };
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
  stripeReady: () => stripeIsReady,
  getStripeClient: () => ({}),
} });
after(() => mock.restoreAll());

test("orders and shipping details are private to buyer/seller/owner; expired legacy access does not block members", async () => {
  const { default: routes } = await import("./marketplace");
  const app = express(); app.use(express.json()); app.use("/api", routes);
  const server = createServer(app); server.listen(0, "127.0.0.1"); await once(server, "listening");
  const address = server.address(); assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}/api/collectors/marketplace`;
  const originalAppUrl = process.env.POPCORN_APP_URL;
  process.env.POPCORN_APP_URL = "https://example.invalid";
  const request = (user?: string, path = "/orders", post = false, body: unknown = { action: "release" }) => fetch(`${base}${path}`, {
    method: post ? "POST" : "GET", headers: { ...(user ? { "x-test-user": user } : {}), Origin: "https://example.invalid", "Content-Type": "application/json" },
    ...(post ? { body: JSON.stringify(body) } : {}),
  });
  try {
    assert.equal((await request()).status, 401);
    const trackingPath = `/orders/${orderId}/tracking`;
    assert.equal((await request(undefined, trackingPath)).status, 401);
    assert.notEqual((await request("lapsed", trackingPath)).status, 402);
    assert.equal((await request("outsider", trackingPath)).status, 404);
    assert.equal((await request("buyer", "/orders/not-valid/tracking")).status, 400);
    for (const user of ["buyer", "seller", "owner"]) {
      const response = await request(user, trackingPath);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("cache-control"), "private, no-store");
      const progress = await response.json() as { status: string; events: unknown[] };
      assert.equal(progress.status, "unknown");
      assert.deepEqual(progress.events, []);
    }
    assert.equal((await request(undefined, "/reseller-rankings")).status, 401);
    assert.equal((await request("missing")).status, 403);
    for (const path of ["/orders", "/payouts", "/reseller-rankings", "/onboard", "/listings/1/checkout", `/orders/${orderId}/action`]) {
      assert.notEqual((await request("lapsed", path, !["/orders", "/payouts", "/reseller-rankings"].includes(path))).status, 402);
    }
    for (const user of ["buyer", "seller", "owner"]) {
      const response = await request(user);
      assert.equal(response.status, 200); assert.equal(response.headers.get("cache-control"), "private, no-store");
      const data = await response.json() as Array<{ shippingDetails: unknown }>;
      assert.equal(data.length, 1); assert.deepEqual(data[0].shippingDetails, storedOrder.shipping_details);
    }
    const archivePath = `/orders/${orderId}/action`;
    stripeIsReady = true;
    assert.equal((await request("buyer", archivePath, true, { action: "archive_external" })).status, 403);
    const archived = await request("owner", archivePath, true, { action: "archive_external" });
    assert.equal(archived.status, 200);
    const archivedOrder = await archived.json() as { state: string; manuallyArchived: boolean; transferId: string | null; releasedAt: string | null };
    assert.equal(archivedOrder.state, "paid", "external archival leaves Stripe payment state unchanged");
    assert.equal(archivedOrder.manuallyArchived, true);
    assert.equal(archivedOrder.transferId, null);
    assert.equal(archivedOrder.releasedAt, null);
    assert.equal((await request("owner", archivePath, true, { action: "restore_external_archive" })).status, 200);
    assert.equal(storedOrder.manual_archived_at, null);
    stripeIsReady = false;
    storedOrder.state = "listed";
    for (const user of ["buyer", "seller", "owner"]) {
      const response = await request(user);
      assert.equal(response.status, 200);
      const data = await response.json() as Array<{ state: string; shippingDetails: unknown }>;
      if (user === "buyer") assert.deepEqual(data, [], "unpaid orders stay hidden from buyers");
      else {
        assert.equal(data.length, 1, "seller and owner can see unpaid inventory holds");
        assert.equal(data[0].state, "listed");
        assert.equal(data[0].shippingDetails, null, "do not expose delivery address before payment");
      }
    }
    storedOrder.state = "paid";
    const outsider = await request("outsider");
    assert.equal(outsider.status, 200);
    assert.deepEqual(await outsider.json(), []);
    storedOrder.delivered_at = new Date();
    for (const [actor, expected] of [["buyer", true], ["owner", false], [null, false]] as const) {
      storedOrder.delivery_confirmed_by = actor;
      const response = await request("buyer");
      const [order] = await response.json() as Array<{ buyerAcceptedDelivery: boolean }>;
      assert.equal(order.buyerAcceptedDelivery, expected);
    }
    const { guestBuyerScope } = await import("../lib/marketplaceGuestAccess");
    storedOrder.buyer_email = "buyer@example.invalid";
    storedOrder.delivery_confirmed_by = guestBuyerScope(storedOrder.buyer_email);
    const [claimedGuest] = await (await request("buyer")).json() as Array<{ buyerAcceptedDelivery: boolean }>;
    assert.equal(claimedGuest.buyerAcceptedDelivery, true);
    const payouts = await request("seller", "/payouts");
    const status = await payouts.json() as { checkoutAvailable: boolean };
    assert.equal(status.checkoutAvailable, false);
  } finally {
    if (originalAppUrl === undefined) delete process.env.POPCORN_APP_URL;
    else process.env.POPCORN_APP_URL = originalAppUrl;
    await new Promise<void>((resolve, reject) => { server.close(error => error ? reject(error) : resolve()); server.closeAllConnections(); });
  }
});
