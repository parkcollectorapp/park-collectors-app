import assert from "node:assert/strict";
import { test } from "node:test";
import type Stripe from "stripe";
import type { PoolClient } from "@workspace/db";
import { reassignMarketplaceOrder } from "./orderReassignment";

const orderId = "10000000-0000-4000-8000-000000000021";
const oldSeller = "old-seller";
const newSeller = "new-seller";
const owner = "owner";

function fixture(overrides: Record<string, unknown> = {}, stripeOverrides: Record<string, unknown> = {}) {
  const state: Record<string, any> = {
    id: orderId, buyer_id: "buyer", seller_id: oldSeller, seller_account_id: "acct-old",
    bucket_name: "Fixture bucket", state: "paid", paid_at: new Date(), shipped_at: null,
    delivered_at: null, released_at: null, transfer_id: null, refund_id: null,
    charge_id: "ch_fixture", gross_cents: 10000, carrier: null, tracking_number: null,
    label_state: null, label_purchased_at: null, payout_net_cents: null,
    delivery_issue_open: false, payout_allocations_exist: false,
    buyer_name: "Fixture buyer", buyer_email: "buyer@example.invalid",
    seller_name: "Mitch", seller_email: "mitch@example.invalid", is_catalog_bucket: true,
    item_cents: 9000, shipping_cents: 1000, net_cents: 8500, ship_by: new Date(),
    ...overrides,
  };
  const calls: { query: string; params: unknown[] }[] = [];
  let stripeCalls = 0;
  const sql = {
    query: async (query: string, params: unknown[] = []) => {
      calls.push({ query, params });
      if (query.includes("FROM marketplace_orders o")) return { rows: [{ ...state }] };
      if (query.includes("FROM collector_profiles p JOIN seller_payout_accounts")) return {
        rows: [{ id: newSeller, name: "Mitch", stripe_account_id: "acct-new", suspended_at: null }],
      };
      if (query.includes("SELECT stripe_account_id FROM seller_payout_accounts")) return { rows: [{ stripe_account_id: "acct-new" }] };
      if (query.includes("SELECT suspended_at FROM member_account_controls")) return { rows: [] };
      if (query.includes("UPDATE marketplace_orders SET seller_id")) {
        state.seller_id = params[1]; state.seller_account_id = params[2];
        return { rows: [{ id: orderId }] };
      }
      return { rows: [] };
    },
  } as unknown as Pick<PoolClient, "query">;
  const stripe = {
    charges: { retrieve: async () => {
      stripeCalls++;
      return { paid: true, refunded: false, disputed: false, amount_refunded: 0, amount: 10000 };
    } },
    transfers: { list: async () => {
      stripeCalls++;
      return { data: [] };
    } },
    v2: { core: { accounts: { retrieve: async () => {
      stripeCalls++;
      return {
        closed: false,
        configuration: { recipient: { capabilities: { stripe_balance: {
          stripe_transfers: { status: "active" }, payouts: { status: "active" },
        } } } },
      };
    } } } },
    ...stripeOverrides,
  } as unknown as Stripe;
  return { sql, stripe, state, calls, get stripeCalls() { return stripeCalls; } };
}

test("owner reassignment changes seller and payout account atomically and records history", async () => {
  const f = fixture();
  const result = await reassignMarketplaceOrder(f.sql, f.stripe, orderId, owner, oldSeller, newSeller);
  assert.deepEqual(result, { orderId, previousSellerId: oldSeller, newSellerId: newSeller, newSellerName: "Mitch" });
  assert.equal(f.state.seller_id, newSeller);
  assert.equal(f.state.seller_account_id, "acct-new");
  assert.ok(f.calls.some(call => call.query.includes("INSERT INTO marketplace_order_reassignments") &&
    call.params[2] === oldSeller && call.params[3] === newSeller && call.params[4] === "acct-old" && call.params[5] === "acct-new"));
  assert.equal(f.calls.filter(call => call.query.includes("INSERT INTO member_notification_events")).length, 3);
  const reassignmentEmails = f.calls.filter(call => call.query.includes("INSERT INTO marketplace_email_deliveries"));
  assert.equal(reassignmentEmails.length, 2);
  assert.ok(reassignmentEmails.every(call => String(call.params[0]).startsWith(`market-order:${orderId}:reassigned:`)));
  assert.ok(f.calls.some(call => call.query === "COMMIT"));
});

test("reassignment refuses shipped or payout-started orders before contacting Stripe", async () => {
  for (const overrides of [
    { state: "shipped", shipped_at: new Date() },
    { transfer_id: "tr_existing" },
    { payout_net_cents: 5000 },
    { label_state: "purchased" },
    { delivery_issue_open: true },
  ]) {
    const f = fixture(overrides);
    await assert.rejects(
      reassignMarketplaceOrder(f.sql, f.stripe, orderId, owner, oldSeller, newSeller),
      /can be reassigned/i,
    );
    assert.equal(f.stripeCalls, 0);
    assert.equal(f.calls.some(call => call.query.includes("UPDATE marketplace_orders SET seller_id")), false);
  }
});

test("reassignment requires a ready Stripe account and no previous transfer", async () => {
  const pendingAccount = fixture({}, { v2: { core: { accounts: { retrieve: async () => ({
    closed: false, configuration: { recipient: { capabilities: { stripe_balance: {
      stripe_transfers: { status: "pending" }, payouts: { status: "active" },
    } } } },
  }) } } } });
  await assert.rejects(reassignMarketplaceOrder(pendingAccount.sql, pendingAccount.stripe, orderId, owner, oldSeller, newSeller),
    /not ready for transfers/i);
  assert.equal(pendingAccount.calls.some(call => call.query.includes("UPDATE marketplace_orders SET seller_id")), false);

  const priorTransfer = fixture({}, { transfers: { list: async () => ({ data: [{ id: "tr_existing" }] }) } });
  await assert.rejects(reassignMarketplaceOrder(priorTransfer.sql, priorTransfer.stripe, orderId, owner, oldSeller, newSeller),
    /transfer already exists/i);
  assert.equal(priorTransfer.calls.some(call => call.query.includes("UPDATE marketplace_orders SET seller_id")), false);
});

test("reassignment requires the expected current seller and does not assign the buyer", async () => {
  const stale = fixture({ seller_id: "someone-else" });
  await assert.rejects(reassignMarketplaceOrder(stale.sql, stale.stripe, orderId, owner, oldSeller, newSeller),
    /assignment changed/i);
  const buyer = fixture();
  await assert.rejects(reassignMarketplaceOrder(buyer.sql, buyer.stripe, orderId, owner, oldSeller, "buyer"),
    /buyer cannot be assigned/i);
});
