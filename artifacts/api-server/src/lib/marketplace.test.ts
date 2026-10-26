import assert from "node:assert/strict";
import { test, after } from "node:test";
import Stripe from "stripe";
import { pool } from "@workspace/db";
import { Marketplace } from "./marketplace";
import { mayAct, saleAmounts } from "./marketplacePolicy";

after(async () => { await pool.end(); });

test("seller fee is exactly 5% of item plus shipping, rounded to cents", () => {
  assert.deepEqual(saleAmounts("100.00", "10.00"), { itemCents: 10000, shippingCents: 1000, grossCents: 11000, feeCents: 550, netCents: 10450 });
  assert.equal(saleAmounts("24.99", "5.00").feeCents, 150);
  for (const args of [[0, 10], [10, -1], [1.001, 0], [999999.99, 1], [NaN, 0]]) assert.throws(() => saleAmounts(args[0], args[1]));
});

test("order actions reject outsiders, early release, seller delivery confirmation, and buyer refunds", () => {
  const order = { buyer_id: "buyer", seller_id: "seller", state: "paid" };
  assert.throws(() => mayAct(order, "intruder", false, "verify"));
  assert.throws(() => mayAct(order, "owner", true, "release"));
  assert.throws(() => mayAct({ ...order, state: "shipped" }, "seller", false, "receive"));
  assert.throws(() => mayAct(order, "buyer", false, "refund"));
  mayAct(order, "seller", false, "ship");
});

test("isolated PostgreSQL marketplace lifecycle: checkout, signed payment, shipment, delivery, one transfer, refunds and cancellation", async () => {
  const client = await pool.connect();
  const tables = ["collector_profiles", "buckets", "listings", "seller_payout_accounts", "marketplace_orders"];
  const { rows: [before] } = await client.query("SELECT count(*)::int AS profiles FROM public.collector_profiles");
  const sessions = new Map<string, Record<string, unknown>>();
  const transfers: { id: string; amount: number; destination: string; reversed: boolean; metadata: { marketplaceOrderId: string } }[] = [];
  let refundCount = 0, payoutReady = true;
  const stripe = {
    accounts: { retrieve: async (id: string | null) => id ? { details_submitted: true, payouts_enabled: payoutReady, capabilities: { transfers: payoutReady ? "active" : "pending" } }
      : { country: "US", settings: { payouts: { schedule: { interval: "manual" } } } } },
    checkout: { sessions: {
      create: async (params: { client_reference_id: string; metadata: { marketplaceOrderId: string }; payment_intent_data: { transfer_group: string }; line_items: Array<{ price_data: { unit_amount: number } }> }) => {
        assert.equal(params.payment_intent_data.transfer_group, params.metadata.marketplaceOrderId);
        const id = `cs_test_${sessions.size + 1}`;
        const session = { id, client_reference_id: params.client_reference_id, metadata: params.metadata,
          status: "open", payment_status: "unpaid", currency: "usd", mode: "payment",
          amount_total: params.line_items.reduce((total, line) => total + line.price_data.unit_amount, 0),
          url: `https://checkout.stripe.com/c/pay/${id}`, payment_intent: `pi_${id}`,
          collected_information: { shipping_details: { name: "Fixture Buyer", address: { line1: "Test address", country: "US" } } },
        };
        sessions.set(id, session); return session;
      },
      retrieve: async (id: string) => sessions.get(id),
      expire: async (id: string) => { const session = sessions.get(id)!; session.status = "expired"; return session; },
    } },
    paymentIntents: { retrieve: async (id: string) => {
      const session = [...sessions.values()].find(s => s.payment_intent === id)!;
      return { id, status: "succeeded", amount_received: session.amount_total, currency: "usd", metadata: session.metadata, latest_charge: `ch_${id}` };
    } },
    charges: { retrieve: async (id: string) => ({ id, paid: true, refunded: false, disputed: false, amount_refunded: 0, amount: 11000 }) },
    transfers: {
      list: async ({ transfer_group }: { transfer_group: string }) => ({ data: transfers.filter(t => t.metadata.marketplaceOrderId === transfer_group) }),
      create: async (params: { amount: number; destination: string; source_transaction: string; metadata: { marketplaceOrderId: string } }) => {
        assert.ok(params.source_transaction.startsWith("ch_"));
        const transfer = { ...params, currency: "usd", id: `tr_${transfers.length + 1}`, reversed: false }; transfers.push(transfer); return transfer;
      },
    },
    refunds: { list: async () => ({ data: [] }), create: async () => { refundCount++; return { id: "re_test", status: "succeeded" }; } },
  } as unknown as Stripe;
  try {
    for (const table of tables) await client.query(`CREATE TEMP TABLE ${table} (LIKE public.${table} INCLUDING DEFAULTS INCLUDING CONSTRAINTS)`);
    await client.query("SET search_path TO pg_temp,public");
    await client.query(`INSERT INTO collector_profiles (id,name,email,phone,group_confirmed) VALUES
      ('buyer','Fixture Buyer','fixture-buyer@example.invalid','fixture',true),
      ('seller','Fixture Seller','fixture-seller@example.invalid','fixture',true)`);
    await client.query("INSERT INTO buckets (id,name,year,destination,park) VALUES ('fixture','Not real catalog data',2026,'Fixture','Fixture')");
    await client.query("INSERT INTO seller_payout_accounts (member_id,stripe_account_id) VALUES ('seller','acct_fixture')");
    for (const id of [1,2,3,4]) await client.query("INSERT INTO listings (id,bucket_id,member_id,type,price,shipping_price,condition) VALUES ($1,'fixture','seller','sale',100,10,'Fixture')", [id]);
    const market = new Marketplace(client, stripe);
    assert.equal((await market.payoutStatus("seller")).ready, true);
    payoutReady = false;
    await assert.rejects(market.checkout(1, "buyer", "https://example.invalid"), /onboarding/);
    payoutReady = true;
    await assert.rejects(market.checkout(1, "seller", "https://example.invalid"), /own listing/);
    const checkout = await market.checkout(1, "buyer", "https://example.invalid");
    assert.match(checkout.url, /^https:\/\/checkout.stripe.com\//);
    let { rows: [order] } = await client.query("SELECT * FROM marketplace_orders WHERE listing_id=1");
    assert.equal(order.state, "listed");
    assert.equal(order.gross_cents, 11000); assert.equal(order.fee_cents, 550); assert.equal(order.net_cents, 10450);
    await assert.rejects(market.checkout(1, "someone-else", "https://example.invalid"), /reserved|sold/);
    const session = sessions.get(order.checkout_session_id)!;
    session.status = "complete"; session.payment_status = "paid";
    // Signature verification uses a generated test-only signing secret, not a
    // fabricated trust header or an auth bypass in the application.
    const payload = JSON.stringify({ id: "evt_fixture", object: "event", type: "checkout.session.completed", data: { object: session } });
    const sdk = new Stripe("sk_test_fixture_not_used_for_network");
    const signature = Stripe.webhooks.generateTestHeaderString({ payload, secret: "whsec_fixture" });
    assert.throws(() => sdk.webhooks.constructEvent(payload, signature, "whsec_wrong"));
    const event = sdk.webhooks.constructEvent(payload, signature, "whsec_fixture");
    await market.processEvent(event);
    await market.processEvent(event); // webhook retry is idempotent
    order = await market.order(order.id);
    assert.equal(order.state, "paid");
    assert.equal(transfers.length, 0);
    await assert.rejects(market.act(order.id, "owner", true, "release"), /not allowed/);
    await assert.rejects(market.act(order.id, "seller", false, "ship", "", ""), /required/);
    await market.act(order.id, "seller", false, "ship", "USPS", "TEST-TRACKING");
    assert.equal((await market.order(order.id)).state, "shipped");
    await market.act(order.id, "buyer", false, "receive");
    assert.equal((await market.order(order.id)).state, "released");
    assert.equal(transfers.length, 1); assert.equal(transfers[0].amount, 10450);
    await assert.rejects(market.act(order.id, "buyer", false, "receive"), /not allowed/);
    assert.equal(transfers.length, 1);

    await market.checkout(2, "buyer", "https://example.invalid");
    let { rows: [refundOrder] } = await client.query("SELECT * FROM marketplace_orders WHERE listing_id=2");
    const paid2 = sessions.get(refundOrder.checkout_session_id)!; paid2.status = "complete"; paid2.payment_status = "paid";
    await market.act(refundOrder.id, "buyer", false, "verify");
    await market.act(refundOrder.id, "owner", true, "refund");
    refundOrder = await market.order(refundOrder.id);
    assert.equal(refundOrder.state, "refunded"); assert.equal(refundCount, 1);
    assert.equal(transfers.length, 1);

    await market.checkout(3, "buyer", "https://example.invalid");
    const { rows: [cancel] } = await client.query("SELECT * FROM marketplace_orders WHERE listing_id=3");
    await market.act(cancel.id, "buyer", false, "cancel");
    assert.equal((await market.order(cancel.id)).state, "canceled");
    assert.equal((await client.query("SELECT status FROM listings WHERE id=3")).rows[0].status, "listed");

    // Owner confirmation and transfer are deliberately distinct steps.
    await market.checkout(4, "buyer", "https://example.invalid");
    const { rows: [manual] } = await client.query("SELECT * FROM marketplace_orders WHERE listing_id=4");
    const paid4 = sessions.get(manual.checkout_session_id)!; paid4.status = "complete"; paid4.payment_status = "paid";
    await market.act(manual.id, "buyer", false, "verify");
    await market.act(manual.id, "seller", false, "ship", "UPS", "TEST-OWNER");
    await market.act(manual.id, "owner", true, "confirm_delivery");
    assert.equal((await market.order(manual.id)).state, "delivered");
    assert.equal(transfers.length, 1);
    await market.act(manual.id, "owner", true, "release");
    assert.equal(transfers.length, 2);
    const { rows: [after] } = await client.query("SELECT count(*)::int AS profiles FROM public.collector_profiles");
    assert.equal(after.profiles, before.profiles, "no real profiles/founding spots changed");
  } finally {
    await client.query("ROLLBACK");
    for (const table of tables.reverse()) await client.query(`DROP TABLE IF EXISTS pg_temp.${table}`);
    await client.query("RESET search_path");
    client.release();
  }
});
