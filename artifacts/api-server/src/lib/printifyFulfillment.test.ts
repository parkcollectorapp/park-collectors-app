import assert from "node:assert/strict";
import { test, after } from "node:test";
import Stripe from "stripe";
import { pool, type PoolClient } from "@workspace/db";
import { Marketplace } from "./marketplace";
import { checkoutSelection } from "./marketplaceBundles";
import { createPrintifyShippingQuote, verifyShippingQuote } from "./marketplaceShipping";
import { PrintifyApiError, type PrintifyClient } from "./printifyClient";
import { EasyPostLabelError, type LabelProvider } from "./easyPostLabels";

// Printify fulfillment tests. Same harness style as marketplace.test.ts:
// real Postgres temp tables, a hand-rolled fake Stripe, and an injected
// fake PrintifyClient — no network, no real Printify orders, no real
// money. Requires DATABASE_URL (and SESSION_SECRET or
// POPCORN_ADMIN_EMAIL for the quote signing key), like the other
// marketplace tests.

after(async () => { await pool.end(); });

const ADDRESS = { name: "Fixture Buyer", line1: "1 Test Way", city: "Beverly Hills", state: "CA", postalCode: "90210", country: "US" };

function fakePrintify() {
  const orders = new Map<string, Record<string, unknown> & { status: string; external_id?: string }>();
  const state = {
    orders, createCalls: 0, sendCalls: 0, nextId: 1,
    sendMode: "ok" as "ok" | "payment-error" | "stay-pending" | "server-error",
  };
  const client: PrintifyClient = {
    listShops: async () => [{ id: 30328968, title: "Fixture shop" }],
    getProduct: async () => { throw new Error("not used in these tests"); },
    calculateShipping: async () => [{ id: 1, total_shipping: 539 }],
    getProviderShipping: async () => ({ profiles: [] }),
    createOrder: async (_shopId, request) => {
      state.createCalls++;
      if ([...orders.values()].some(order => order.external_id === request.external_id))
        throw new PrintifyApiError(409, "an order with this external_id already exists");
      const order = { id: `po_${state.nextId++}`, status: "pending", external_id: request.external_id,
        line_items: request.line_items, address_to: request.address_to, shipments: [] as unknown[] };
      orders.set(order.id, order);
      return order as never;
    },
    getOrder: async (_shopId, orderId) => {
      const order = orders.get(orderId);
      if (!order) throw new PrintifyApiError(404, "order not found");
      return order as never;
    },
    findOrderByExternalId: async (_shopId, externalId) =>
      ([...orders.values()].find(order => order.external_id === externalId) ?? null) as never,
    sendToProduction: async (_shopId, orderId) => {
      state.sendCalls++;
      const order = orders.get(orderId);
      if (!order) throw new PrintifyApiError(404, "order not found");
      if (state.sendMode === "payment-error")
        throw new PrintifyApiError(422, JSON.stringify({ errors: { reason: "Payment method required: add a payment method or balance." } }));
      if (state.sendMode === "server-error") throw new PrintifyApiError(500, "printify exploded");
      if (state.sendMode === "ok") order.status = "in-production";
      return order as never;
    },
    cancelOrder: async (_shopId, orderId) => {
      const order = orders.get(orderId);
      if (!order) throw new PrintifyApiError(404, "order not found");
      order.status = "canceled";
      return order as never;
    },
  };
  return { client, state };
}

function fakeStripe() {
  const sessions = new Map<string, Record<string, unknown> & { payment_intent: string; amount_total: number }>();
  const transfers: Record<string, unknown>[] = [];
  const state = { sessions, transfers, transferFailures: 0 };
  const stripe = {
    v2: { core: { accounts: { retrieve: async () => ({
      configuration: { recipient: { capabilities: { stripe_balance: {
        payouts: { status: "active" }, stripe_transfers: { status: "active" },
      } } } },
    }) } } },
    accounts: { retrieve: async (id: string | null) => id
      ? { details_submitted: true, payouts_enabled: true, capabilities: { transfers: "active" } }
      : { country: "US", settings: { payouts: { schedule: { interval: "manual" } } } } },
    checkout: { sessions: {
      create: async (params: { client_reference_id: string; metadata: { marketplaceOrderId: string };
        payment_intent_data: { shipping: unknown };
        line_items: Array<{ quantity?: number; price_data: { unit_amount: number } }> }) => {
        const id = `cs_test_${sessions.size + 1}`;
        const session = { id, client_reference_id: params.client_reference_id, metadata: params.metadata,
          status: "open", payment_status: "unpaid", currency: "usd", mode: "payment",
          amount_total: params.line_items.reduce((total, line) => total + line.price_data.unit_amount * (line.quantity ?? 1), 0),
          url: `https://checkout.stripe.com/c/pay/${id}`, payment_intent: `pi_${id}`,
          collected_information: { shipping_details: params.payment_intent_data.shipping } };
        sessions.set(id, session as never); return session;
      },
      retrieve: async (id: string) => sessions.get(id),
      expire: async (id: string) => { const session = sessions.get(id)!; session.status = "expired"; return session; },
    } },
    paymentIntents: { retrieve: async (id: string) => {
      const session = [...sessions.values()].find(s => s.payment_intent === id)!;
      return { id, status: "succeeded", amount_received: session.amount_total, currency: "usd",
        metadata: session.metadata, latest_charge: `ch_${id}` };
    } },
    charges: { retrieve: async (id: string) => ({ id, paid: true, refunded: false, disputed: false, amount_refunded: 0,
      amount: [...sessions.values()].find(s => `ch_${s.payment_intent}` === id)?.amount_total ?? 0 }) },
    transfers: {
      list: async ({ transfer_group }: { transfer_group: string }) =>
        ({ data: transfers.filter(t => (t.metadata as { marketplaceOrderId: string }).marketplaceOrderId === transfer_group) }),
      create: async (params: Record<string, unknown>) => {
        if (state.transferFailures > 0) { state.transferFailures--; throw new Error("stripe transfer exploded"); }
        const transfer = { ...params, currency: "usd", id: `tr_${transfers.length + 1}`, reversed: false };
        transfers.push(transfer); return transfer;
      },
    },
    refunds: { list: async () => ({ data: [] }), create: async () => ({ id: "re_test", status: "succeeded", amount: 0 }) },
  } as unknown as Stripe;
  return { stripe, state };
}

const noLabelProvider: LabelProvider = {
  create: async () => { throw new EasyPostLabelError("Labels are not used for Printify orders.", true); },
  retrieve: async () => { throw new Error("not used"); },
  buy: async () => { throw new Error("not used"); },
};

const TEMP_TABLES = ["collector_profiles", "buckets", "listings", "marketplace_offers", "seller_payout_accounts",
  "seller_shipping_profiles", "marketplace_orders", "cancellation_fee_allocations", "bucket_states",
  "catalog_design_members", "marketplace_email_deliveries", "member_notification_events",
  "order_delivery_issues", "seller_reviews", "bucket_announcement_log"];
const PRINTIFY_TEMP_TABLES = ["printify_products", "printify_variants", "printify_orders"];

async function setup() {
  const client = await pool.connect();
  try {
    return await setupWithClient(client);
  } catch (err) {
    // Never leak the pool client on a failed setup: the tests release only
    // through a returned ctx, so a throw here leaves the client checked
    // out forever and the after hook's pool.end() waits on it
    // indefinitely — the suite finishes but the process never exits.
    // Passing the error destroys the half-initialized session (temp
    // tables, SET search_path) instead of returning it to the pool.
    client.release(err as Error);
    throw err;
  }
}

async function teardown(ctx: Awaited<ReturnType<typeof setup>>) {
  // Drop the temp tables before returning the session to the pool, the
  // same cleanup marketplace.test.ts does: a reused session would
  // otherwise fail the next setup's CREATE TEMP TABLE with "already
  // exists" (and keep this test's search_path).
  try {
    for (const table of [...TEMP_TABLES, ...PRINTIFY_TEMP_TABLES].reverse())
      await ctx.client.query(`DROP TABLE IF EXISTS pg_temp.${table}`);
  } finally { ctx.client.release(); }
}

async function setupWithClient(client: PoolClient) {
  for (const table of TEMP_TABLES)
    await client.query(`CREATE TEMP TABLE ${table} (LIKE public.${table} INCLUDING DEFAULTS INCLUDING CONSTRAINTS INCLUDING INDEXES)`);
  await client.query("SET search_path TO pg_temp,public");
  // The test database may predate the Printify initializer; add the column
  // to the temp copy and create the Printify tables with the same DDL the
  // initializer uses in production.
  await client.query("ALTER TABLE pg_temp.listings ADD COLUMN IF NOT EXISTS fulfillment_type text NOT NULL DEFAULT 'seller_ship'");
  await client.query(`CREATE TEMP TABLE printify_products (
    listing_id integer PRIMARY KEY, shop_id text NOT NULL, product_id text NOT NULL,
    image_url text NOT NULL, shipping_first_cents integer NOT NULL,
    shipping_additional_cents integer NOT NULL)`);
  await client.query(`CREATE TEMP TABLE printify_variants (
    listing_id integer NOT NULL, size text NOT NULL, variant_id integer NOT NULL,
    sort integer NOT NULL DEFAULT 0, PRIMARY KEY (listing_id, size))`);
  await client.query(`CREATE TEMP TABLE printify_orders (
    order_id text PRIMARY KEY, printify_order_id text UNIQUE, size text NOT NULL,
    variant_id integer NOT NULL, quantity integer NOT NULL DEFAULT 1,
    status text NOT NULL DEFAULT 'awaiting_payment', attempts integer NOT NULL DEFAULT 0,
    last_error text, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now())`);
  await client.query(`INSERT INTO collector_profiles (id,name,email,phone,group_confirmed) VALUES
    ('buyer','Fixture Buyer','printify-buyer@example.invalid','5551234567',true),
    ('seller','Fixture Seller','printify-seller@example.invalid','fixture',true),
    ('admin-owner','Fixture Owner','printify-owner@example.invalid','fixture',true)`);
  process.env.POPCORN_ADMIN_EMAIL = "printify-owner@example.invalid";
  await client.query("INSERT INTO seller_payout_accounts (member_id,stripe_account_id) VALUES ('seller','acct_fixture')");
  // Deliberately NO seller_shipping_profiles row for 'seller': Printify is
  // the shipper, so tee checkout must not need one.
  await client.query(`INSERT INTO listings (id,bucket_id,member_id,type,price,shipping_price,seller_zip,condition,notes,
      status,review_status,quantity_available,bundle_eligible,photo_source,photo_ids,item_title,fulfillment_type)
    VALUES (101,NULL,'seller','sale',27.95,0,NULL,'New','Printed to order','listed','approved',999,false,
      'printify','[]'::jsonb,'Fixture Group Tee','printify')`);
  await client.query("INSERT INTO printify_products VALUES (101,'30328968','prod_fixture','https://example.invalid/tee.png',539,200)");
  await client.query("INSERT INTO printify_variants VALUES (101,'S',110,0),(101,'M',111,1),(101,'L',112,2)");
  await client.query("INSERT INTO buckets (id,name,year,destination,park) VALUES ('fixture','Fixture bucket',2026,'Fixture','Fixture')");
  await client.query(`INSERT INTO listings (id,bucket_id,member_id,type,price,shipping_price,seller_zip,condition,
      review_status,photo_source,photo_ids)
    VALUES (102,'fixture','seller','sale',50,0,'30301','Fixture','approved','upload',
      '["11111111-1111-4111-8111-111111111111"]'::jsonb)`);
  const printify = fakePrintify();
  const stripeFake = fakeStripe();
  const market = new Marketplace(client, stripeFake.stripe, noLabelProvider, printify.client);
  return { client, market, printify, stripeState: stripeFake.state };
}

async function buyTee(ctx: Awaited<ReturnType<typeof setup>>, size = "M", quantity = 1) {
  const quantities = quantity > 1 ? { "101": quantity } : undefined;
  const selection = await checkoutSelection(ctx.client, 101, "buyer", undefined, false, quantities);
  const quote = createPrintifyShippingQuote(selection.listing, "buyer", {
    postalCode: ADDRESS.postalCode, country: "US", size, quantity, firstCents: 539, additionalCents: 200 });
  const link = await ctx.market.checkout(101, "buyer", "https://example.invalid",
    { quoteToken: quote.quoteToken, address: ADDRESS, size, ...(quantities ? { quantities } : {}) });
  const { rows: [order] } = await ctx.client.query(
    "SELECT * FROM marketplace_orders WHERE listing_id=101 ORDER BY created_at DESC LIMIT 1");
  return { link, order };
}

async function payOrder(ctx: Awaited<ReturnType<typeof setup>>, order: { id: string; checkout_session_id: string }) {
  const session = ctx.stripeState.sessions.get(order.checkout_session_id)!;
  session.status = "complete"; session.payment_status = "paid";
  const payload = JSON.stringify({ id: `evt_${order.id}`, object: "event",
    type: "checkout.session.completed", data: { object: session } });
  const sdk = new Stripe("sk_test_fixture_not_used_for_network");
  const signature = Stripe.webhooks.generateTestHeaderString({ payload, secret: "whsec_fixture" });
  const event = sdk.webhooks.constructEvent(payload, signature, "whsec_fixture");
  await ctx.market.processEvent(event);
  return event;
}

test("printify quote: flat first + additional math, size bound into the signed token, US only", () => {
  const listing = { id: 101, bucket_id: null, price: "27.95", seller_zip: null, package_weight_oz: null,
    product_category: "bucket", sale_unit: "single", item_count: 1 } as never;
  const one = createPrintifyShippingQuote(listing, "buyer",
    { postalCode: "90210", size: "M", quantity: 1, firstCents: 539, additionalCents: 200 });
  assert.equal(one.shippingCents, 539);
  assert.equal(one.itemCents, 2795);
  assert.equal(one.grossCents, 2795 + 539);
  const three = createPrintifyShippingQuote(listing, "buyer",
    { postalCode: "90210", size: "M", quantity: 3, firstCents: 539, additionalCents: 200 });
  assert.equal(three.shippingCents, 539 + 2 * 200);
  const verified = verifyShippingQuote(one.quoteToken, listing, "buyer");
  assert.equal(verified.variantSize, "M");
  assert.throws(() => createPrintifyShippingQuote(listing, "buyer",
    { postalCode: "M4B1B3", country: "CA", size: "M", quantity: 1, firstCents: 539, additionalCents: 200 }), /US only/);
  assert.throws(() => createPrintifyShippingQuote(listing, "buyer",
    { postalCode: "90210", size: "", quantity: 1, firstCents: 539, additionalCents: 200 }), /size/i);
});

test("printify checkout succeeds with no seller shipping profile and snapshots size + variant", async () => {
  const ctx = await setup();
  try {
    const { link, order } = await buyTee(ctx);
    assert.match(link.url, /^https:\/\/checkout.stripe.com\//);
    assert.equal(order.fulfillment_policy, "printify-pod-v1");
    assert.equal(order.ship_by, null, "Printify orders never get a seller ship-by deadline");
    const { rows: [snapshot] } = await ctx.client.query("SELECT * FROM printify_orders WHERE order_id=$1", [order.id]);
    assert.equal(snapshot.size, "M");
    assert.equal(snapshot.variant_id, 111);
    assert.equal(snapshot.status, "awaiting_payment");

    // The size is bound to the signed quote: quoting M and checking out L fails.
    const selection = await checkoutSelection(ctx.client, 101, "buyer", undefined, false);
    const quote = createPrintifyShippingQuote(selection.listing, "buyer", {
      postalCode: ADDRESS.postalCode, country: "US", size: "M", quantity: 1, firstCents: 539, additionalCents: 200 });
    await assert.rejects(
      ctx.market.checkout(101, "buyer", "https://example.invalid", { quoteToken: quote.quoteToken, address: ADDRESS, size: "L" }),
      /locked to this order/);

    // A tee can never ride along in a bundle with a seller-shipped item.
    await assert.rejects(
      ctx.market.checkout(101, "buyer", "https://example.invalid",
        { quoteToken: quote.quoteToken, address: ADDRESS, size: "M", listingIds: [101, 102] }),
      /on their own/);

    // And a size means nothing on a normal listing.
    await assert.rejects(
      ctx.market.checkout(102, "buyer", "https://example.invalid", { quoteToken: "unused", address: ADDRESS, size: "M" }),
      /print-on-demand tees/);
  } finally { await teardown(ctx); }
});

test("payment creates exactly one Printify order and releases the payout once, at purchase", async () => {
  const ctx = await setup();
  try {
    const { order } = await buyTee(ctx);
    const event = await payOrder(ctx, order);
    await ctx.market.processEvent(event); // webhook retry must not double anything
    const saved = await ctx.market.order(order.id);
    assert.equal(saved.state, "released");
    assert.ok(saved.transfer_id);
    assert.equal(ctx.printify.state.createCalls, 1, "exactly one Printify order created");
    assert.equal(ctx.printify.state.sendCalls, 1, "sent to production exactly once");
    assert.equal(ctx.stripeState.transfers.length, 1, "exactly one seller transfer");
    assert.equal(ctx.stripeState.transfers[0]!.amount, saved.net_cents);
    // Fee breakdown for one $27.95 shirt + $5.39 shipping (gross 3334):
    // standard fees are $5.00 platform + $1.30 processing (2.99% + $0.30)
    // = 630, and the app keeps an extra $1.00 for the shirt, folded into
    // the platform fee — so the seller releases 3334 − 730 = 2604, not
    // the 2704 the standard fees alone would leave.
    assert.equal(saved.gross_cents, 3334);
    assert.equal(saved.platform_fee_cents, 600);
    assert.equal(saved.processing_fee_cents, 130);
    assert.equal(saved.fee_cents, 730);
    assert.equal(saved.net_cents, 2604);
    assert.equal(ctx.stripeState.transfers[0]!.amount, 2604);
    const { rows: [snapshot] } = await ctx.client.query("SELECT * FROM printify_orders WHERE order_id=$1", [order.id]);
    assert.equal(snapshot.status, "in_production");
    assert.ok(snapshot.printify_order_id);
    const remote = [...ctx.printify.state.orders.values()][0]!;
    assert.equal(remote.external_id, `pca-${order.id}`);
    assert.deepEqual((remote.line_items as Array<{ variant_id: number }>).map(item => item.variant_id), [111]);
  } finally { await teardown(ctx); }
});

test("a two-shirt order keeps $2.00 extra for the app ($1.00 per shirt)", async () => {
  const ctx = await setup();
  try {
    const { order } = await buyTee(ctx, "M", 2);
    await payOrder(ctx, order);
    const saved = await ctx.market.order(order.id);
    assert.equal(saved.state, "released");
    // Two shirts: items 5590 + shipping 739 (539 first + 200 additional)
    // = gross 6329. Standard fees: $5.00 × 2 platform + $2.19 processing
    // = 1219, which alone would release 5110. The per-shirt app fee
    // takes another 200, so the recorded platform fee is 1200 and the
    // seller releases 4910.
    assert.equal(saved.gross_cents, 6329);
    assert.equal(saved.platform_fee_cents, 1200);
    assert.equal(saved.processing_fee_cents, 219);
    assert.equal(saved.fee_cents, 1419);
    assert.equal(saved.net_cents, 4910);
    assert.equal(ctx.stripeState.transfers.length, 1, "exactly one seller transfer");
    assert.equal(ctx.stripeState.transfers[0]!.amount, 4910);
    const { rows: [snapshot] } = await ctx.client.query("SELECT * FROM printify_orders WHERE order_id=$1", [order.id]);
    assert.equal(snapshot.quantity, 2, "the app fee scales with the shirt count on the order");
    const remote = [...ctx.printify.state.orders.values()][0]!;
    assert.deepEqual((remote.line_items as Array<{ quantity: number }>).map(item => item.quantity), [2]);
  } finally { await teardown(ctx); }
});

test("a Printify 500 holds the payout; the sweep retries and completes both steps", async () => {
  const ctx = await setup();
  try {
    ctx.printify.state.sendMode = "server-error";
    const { order } = await buyTee(ctx);
    await payOrder(ctx, order);
    let saved = await ctx.market.order(order.id);
    assert.equal(saved.state, "paid");
    assert.equal(saved.transfer_id, null, "no payout while Printify has not accepted the order");
    assert.equal(ctx.stripeState.transfers.length, 0);
    const { rows: [held] } = await ctx.client.query("SELECT * FROM printify_orders WHERE order_id=$1", [order.id]);
    assert.ok(held.last_error, "the failure is recorded for the owner");
    ctx.printify.state.sendMode = "ok";
    const result = await ctx.market.runAutomaticDeliveryReleases();
    assert.equal(result.printify.released, 1);
    saved = await ctx.market.order(order.id);
    assert.equal(saved.state, "released");
    assert.equal(ctx.printify.state.createCalls, 1, "the retry adopts the created order instead of duplicating it");
    assert.equal(ctx.stripeState.transfers.length, 1);
  } finally { await teardown(ctx); }
});

test("a Printify payment failure parks the order as payment_required and never pays out", async () => {
  const ctx = await setup();
  try {
    ctx.printify.state.sendMode = "payment-error";
    const { order } = await buyTee(ctx);
    await payOrder(ctx, order);
    const { rows: [snapshot] } = await ctx.client.query("SELECT * FROM printify_orders WHERE order_id=$1", [order.id]);
    assert.equal(snapshot.status, "payment_required");
    assert.equal(ctx.stripeState.transfers.length, 0);
    const result = await ctx.market.runAutomaticDeliveryReleases();
    assert.equal(result.printify.paymentRequired, 1, "held orders are counted, never silent");
    assert.equal(ctx.printify.state.sendCalls, 1, "payment_required orders are not retried blindly");
    assert.equal(ctx.stripeState.transfers.length, 0);
  } finally { await teardown(ctx); }
});

test("an order left pending after send is treated as payment_required (Printify could not charge)", async () => {
  const ctx = await setup();
  try {
    ctx.printify.state.sendMode = "stay-pending";
    const { order } = await buyTee(ctx);
    await payOrder(ctx, order);
    const { rows: [snapshot] } = await ctx.client.query("SELECT * FROM printify_orders WHERE order_id=$1", [order.id]);
    assert.equal(snapshot.status, "payment_required");
    assert.equal(ctx.stripeState.transfers.length, 0);
  } finally { await teardown(ctx); }
});

test("a payout failure after Printify production is retried without re-creating the Printify order", async () => {
  const ctx = await setup();
  try {
    ctx.stripeState.transferFailures = 1;
    const { order } = await buyTee(ctx);
    await assert.rejects(payOrder(ctx, order), /transfer exploded/);
    let saved = await ctx.market.order(order.id);
    assert.equal(saved.state, "paid");
    const { rows: [snapshot] } = await ctx.client.query("SELECT * FROM printify_orders WHERE order_id=$1", [order.id]);
    assert.equal(snapshot.status, "in_production", "the buyer's shirt is in production even though the payout failed");
    const result = await ctx.market.runAutomaticDeliveryReleases();
    assert.equal(result.printify.released, 1);
    saved = await ctx.market.order(order.id);
    assert.equal(saved.state, "released");
    assert.equal(ctx.printify.state.createCalls, 1, "no second Printify order for the retry");
    assert.equal(ctx.stripeState.transfers.length, 1);
  } finally { await teardown(ctx); }
});

test("the kill switch and dry run both fail safe", async () => {
  const ctx = await setup();
  try {
    process.env.PRINTIFY_FULFILLMENT_ENABLED = "false";
    const first = await buyTee(ctx);
    await payOrder(ctx, first.order);
    let snapshot = (await ctx.client.query("SELECT * FROM printify_orders WHERE order_id=$1", [first.order.id])).rows[0];
    assert.equal(snapshot.status, "on_hold");
    assert.match(snapshot.last_error, /paused/);
    assert.equal(ctx.printify.state.createCalls, 0, "kill switch: nothing is placed");
    assert.equal(ctx.stripeState.transfers.length, 0, "kill switch: nothing is paid out");
    delete process.env.PRINTIFY_FULFILLMENT_ENABLED;

    process.env.PRINTIFY_DRY_RUN = "true";
    const second = await buyTee(ctx);
    await payOrder(ctx, second.order);
    snapshot = (await ctx.client.query("SELECT * FROM printify_orders WHERE order_id=$1", [second.order.id])).rows[0];
    assert.match(snapshot.last_error, /DRY RUN/);
    assert.equal(ctx.printify.state.createCalls, 0, "dry run never calls Printify");
    assert.equal(ctx.stripeState.transfers.length, 1, "dry run still exercises the payout path (Stripe test mode)");
    delete process.env.PRINTIFY_DRY_RUN;
  } finally { await teardown(ctx); }
});
