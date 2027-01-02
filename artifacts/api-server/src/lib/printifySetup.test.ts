import assert from "node:assert/strict";
import { test, after } from "node:test";
import { pool, type PoolClient } from "@workspace/db";
import { buildPrintifySetupStatus, performPrintifySetup } from "./printifySetup";
import { PRINTIFY_TEES } from "./printifySeed";
import { PrintifyApiError, type PrintifyClient, type PrintifyCreateOrderRequest, type PrintifyProduct } from "./printifyClient";

// Printify setup tests. Same harness style as printifyFulfillment.test.ts:
// real Postgres temp tables and an injected fake PrintifyClient — no
// network, no real Printify orders. Requires DATABASE_URL, like the other
// marketplace tests. (Written against the schemas; run in Replit, where
// DATABASE_URL points at a real Postgres.)

after(async () => { await pool.end(); });

const SHOP_ID = "30328968";
const ADMIN_EMAIL = "printify-owner@example.invalid";
const GROUP_TEE = PRINTIFY_TEES[0];
const APP_TEE = PRINTIFY_TEES[1];

function fakeSetupPrintify() {
  const orders = new Map<string, { id: string; status: string; external_id?: string }>();
  const state = {
    orders,
    createCalls: 0,
    cancelCalls: 0,
    getOrderCalls: 0,
    createdRequests: [] as PrintifyCreateOrderRequest[],
    nextId: 1,
    createMode: "ok" as "ok" | "refuse",
    cancelMode: "ok" as "ok" | "fail",
    // When the cancel fails, the order's status at the moment the setup
    // run re-fetches it (Printify's answer to a refused cancel depends on
    // where the order actually stands). Null keeps the created status.
    cancelFailOrderStatus: null as string | null,
  };
  const products: Record<string, PrintifyProduct> = {
    [GROUP_TEE.productId]: {
      id: GROUP_TEE.productId,
      title: GROUP_TEE.title,
      images: [{ src: "https://example.invalid/group-tee.png", is_default: true }],
      variants: [
        { id: 110, title: "Black / S", is_enabled: true },
        { id: 111, title: "Black / M", is_enabled: true },
        { id: 112, title: "Black / L", is_enabled: true },
        { id: 113, title: "Black / 2XL", is_enabled: false },
      ],
    },
    [APP_TEE.productId]: {
      id: APP_TEE.productId,
      title: APP_TEE.title,
      images: [{ src: "https://example.invalid/app-tee.png", is_default: true }],
      variants: [
        { id: 210, title: "Black / S", is_enabled: true },
        { id: 211, title: "Black / M", is_enabled: true },
      ],
    },
  };
  const client: PrintifyClient = {
    listShops: async () => [{ id: 30328968, title: "Fixture shop" }],
    getProduct: async (_shopId, productId) => {
      const product = products[productId];
      if (!product) throw new PrintifyApiError(404, "product not found");
      return product;
    },
    // One item = 539, two items = 739, so the seed derives
    // first=539 / additional=200.
    calculateShipping: async (_shopId, request) => [
      { id: 1, total_shipping: 339 + 200 * (request.line_items[0]?.quantity ?? 1) },
    ],
    createOrder: async (_shopId, request) => {
      state.createCalls++;
      state.createdRequests.push(request);
      if (state.createMode === "refuse")
        throw new PrintifyApiError(422, JSON.stringify({ errors: { reason: "This shop cannot accept API orders." } }));
      const order = { id: `po_check_${state.nextId++}`, status: "pending", external_id: request.external_id };
      orders.set(order.id, order);
      return order as never;
    },
    getOrder: async (_shopId, orderId) => {
      state.getOrderCalls++;
      const order = orders.get(orderId);
      if (!order) throw new PrintifyApiError(404, "order not found");
      return order as never;
    },
    findOrderByExternalId: async (_shopId, externalId) =>
      ([...orders.values()].find(order => order.external_id === externalId) ?? null) as never,
    sendToProduction: async (_shopId, orderId) => {
      const order = orders.get(orderId);
      if (!order) throw new PrintifyApiError(404, "order not found");
      order.status = "in-production";
      return order as never;
    },
    cancelOrder: async (_shopId, orderId) => {
      state.cancelCalls++;
      const order = orders.get(orderId);
      if (state.cancelMode === "fail") {
        if (order && state.cancelFailOrderStatus !== null) order.status = state.cancelFailOrderStatus;
        throw new PrintifyApiError(500, "cancel exploded");
      }
      if (!order) throw new PrintifyApiError(404, "order not found");
      order.status = "canceled";
      return order as never;
    },
  };
  return { client, state };
}

const TEMP_TABLES = ["collector_profiles", "seller_payout_accounts", "listings"];
const PRINTIFY_TEMP_TABLES = ["printify_products", "printify_variants"];

async function setup() {
  const client = await pool.connect();
  try {
    return await setupWithClient(client);
  } catch (err) {
    // Same leak guard as printifyFulfillment.test.ts: never leave the
    // pool client checked out on a failed setup, or pool.end() hangs.
    client.release(err as Error);
    throw err;
  }
}

async function teardown(ctx: Awaited<ReturnType<typeof setup>>) {
  try {
    for (const table of [...TEMP_TABLES, ...PRINTIFY_TEMP_TABLES].reverse())
      await ctx.client.query(`DROP TABLE IF EXISTS pg_temp.${table}`);
  } finally { ctx.client.release(); }
}

async function setupWithClient(client: PoolClient) {
  for (const table of TEMP_TABLES)
    await client.query(`CREATE TEMP TABLE ${table} (LIKE public.${table} INCLUDING DEFAULTS INCLUDING CONSTRAINTS INCLUDING INDEXES)`);
  await client.query("SET search_path TO pg_temp,public");
  await client.query("ALTER TABLE pg_temp.listings ADD COLUMN IF NOT EXISTS fulfillment_type text NOT NULL DEFAULT 'seller_ship'");
  await client.query(`CREATE TEMP TABLE printify_products (
    listing_id integer PRIMARY KEY, shop_id text NOT NULL, product_id text NOT NULL,
    image_url text NOT NULL, shipping_first_cents integer NOT NULL,
    shipping_additional_cents integer NOT NULL)`);
  await client.query(`CREATE TEMP TABLE printify_variants (
    listing_id integer NOT NULL, size text NOT NULL, variant_id integer NOT NULL,
    sort integer NOT NULL DEFAULT 0, PRIMARY KEY (listing_id, size))`);
  await client.query(`INSERT INTO collector_profiles (id,name,email,phone,group_confirmed) VALUES
    ('admin-owner','Fixture Owner','${ADMIN_EMAIL}','fixture',true)`);
  await client.query("INSERT INTO seller_payout_accounts (member_id,stripe_account_id) VALUES ('admin-owner','acct_fixture')");
  const printify = fakeSetupPrintify();
  return { client, printify };
}

function runSetup(ctx: Awaited<ReturnType<typeof setup>>, overrides?: { dryRun?: boolean }) {
  return performPrintifySetup({
    db: ctx.client,
    client: ctx.printify.client,
    shopId: SHOP_ID,
    adminEmail: ADMIN_EMAIL,
    dryRun: overrides?.dryRun ?? false,
    now: () => 1_767_225_600_000,
  });
}

async function listingCount(ctx: Awaited<ReturnType<typeof setup>>) {
  const { rows: [row] } = await ctx.client.query<{ count: number }>("SELECT count(*)::int AS count FROM listings");
  return row!.count;
}

test("run performs the shop check (create then cancel) and seeds both tees once", async () => {
  const ctx = await setup();
  try {
    const statusBefore = await buildPrintifySetupStatus(ctx.client,
      { tokenPresent: true, shopIdPresent: true, fulfillmentEnabled: true, dryRun: false });
    assert.equal(statusBefore.printifyConfigured, true);
    assert.deepEqual(statusBefore.products.map(p => [p.seeded, p.listingId]), [[false, null], [false, null]]);

    const report = await runSetup(ctx);
    assert.equal(report.status, "ok");
    assert.equal(report.seedError, null);

    // Shop check: exactly one order created against a Black group-tee
    // variant at the specified test address, then cancelled.
    assert.equal(ctx.printify.state.createCalls, 1);
    assert.equal(ctx.printify.state.cancelCalls, 1);
    const request = ctx.printify.state.createdRequests[0]!;
    assert.equal(request.external_id, "pca-shop-check-1767225600");
    assert.deepEqual(request.line_items, [{ product_id: GROUP_TEE.productId, variant_id: 110, quantity: 1 }]);
    assert.equal(request.shipping_method, 1);
    assert.equal(request.send_shipping_notification, false);
    assert.equal(request.address_to.first_name, "Shop");
    assert.equal(request.address_to.last_name, "Check");
    assert.equal(request.address_to.address1, "123 Main St");
    assert.equal(request.address_to.city, "New York");
    assert.equal(request.address_to.region, "NY");
    assert.equal(request.address_to.zip, "10001");
    assert.equal(request.address_to.country, "US");
    assert.deepEqual(report.shopCheck, {
      attempted: true, accepted: true, printifyOrderId: "po_check_1",
      externalId: "pca-shop-check-1767225600", cancelled: true,
      requiresManualCancel: false, status: null, error: null,
    });
    assert.equal(ctx.printify.state.orders.get("po_check_1")?.status, "canceled");

    // Seed: both tees created with the live variants (disabled 2XL
    // excluded) and the derived shipping rates.
    assert.ok(report.seed);
    assert.deepEqual(report.seed.tees.map(t => [t.productId, t.status, t.variantCount, t.shippingFirstCents, t.shippingAdditionalCents]), [
      [GROUP_TEE.productId, "created", 3, 539, 200],
      [APP_TEE.productId, "created", 2, 539, 200],
    ]);
    const listingIds = report.seed.tees.map(t => t.listingId);
    assert.equal(new Set(listingIds).size, 2);
    const { rows: listings } = await ctx.client.query(
      "SELECT id, price, fulfillment_type FROM listings ORDER BY id");
    assert.equal(listings.length, 2);
    for (const listing of listings) {
      assert.equal(String(listing.price), "27.95");
      assert.equal(listing.fulfillment_type, "printify");
    }
    const { rows: [variantCount] } = await ctx.client.query<{ count: number }>(
      "SELECT count(*)::int AS count FROM printify_variants");
    assert.equal(variantCount!.count, 5);

    const statusAfter = await buildPrintifySetupStatus(ctx.client,
      { tokenPresent: true, shopIdPresent: true, fulfillmentEnabled: true, dryRun: false });
    assert.deepEqual(statusAfter.products.map(p => [p.seeded, p.listingId]),
      listingIds.map(id => [true, id]));
  } finally { await teardown(ctx); }
});

test("a second run reports alreadySeeded and duplicates nothing", async () => {
  const ctx = await setup();
  try {
    const first = await runSetup(ctx);
    assert.equal(first.status, "ok");
    const second = await runSetup(ctx);
    assert.equal(second.status, "ok");
    // The shop check runs again (a fresh throwaway order, cancelled too)…
    assert.equal(ctx.printify.state.createCalls, 2);
    assert.equal(ctx.printify.state.cancelCalls, 2);
    assert.equal(second.shopCheck?.printifyOrderId, "po_check_2");
    assert.equal(second.shopCheck?.cancelled, true);
    // …but the seed changes nothing and reports the same listings.
    assert.ok(second.seed);
    assert.deepEqual(second.seed.tees.map(t => [t.status, t.listingId, t.variantCount]),
      first.seed!.tees.map(t => ["alreadySeeded", t.listingId, t.variantCount]));
    assert.equal(await listingCount(ctx), 2);
    const { rows: [products] } = await ctx.client.query<{ count: number }>(
      "SELECT count(*)::int AS count FROM printify_products");
    assert.equal(products!.count, 2);
  } finally { await teardown(ctx); }
});

test("a refused shop-check order stops the run before seeding", async () => {
  const ctx = await setup();
  try {
    ctx.printify.state.createMode = "refuse";
    const report = await runSetup(ctx);
    assert.equal(report.status, "shop_check_refused");
    assert.equal(report.shopCheck?.accepted, false);
    assert.equal(report.shopCheck?.printifyOrderId, null);
    assert.match(report.shopCheck?.error ?? "", /cannot accept API orders/);
    assert.equal(report.seed, null);
    assert.equal(ctx.printify.state.cancelCalls, 0);
    assert.equal(await listingCount(ctx), 0);
  } finally { await teardown(ctx); }
});

test("a failed cancellation stops the run and names the Printify order", async () => {
  const ctx = await setup();
  try {
    ctx.printify.state.cancelMode = "fail";
    // The order turns out to be in production by the time the run
    // re-fetches it — not the on-hold state — so the hard stop stands.
    ctx.printify.state.cancelFailOrderStatus = "in-production";
    const report = await runSetup(ctx);
    assert.equal(report.status, "shop_check_cancellation_failed");
    assert.equal(report.shopCheck?.accepted, true);
    assert.equal(report.shopCheck?.printifyOrderId, "po_check_1");
    assert.equal(report.shopCheck?.cancelled, false);
    assert.equal(report.shopCheck?.requiresManualCancel, false);
    assert.equal(report.shopCheck?.status, "in-production");
    assert.equal(ctx.printify.state.getOrderCalls, 1);
    assert.match(report.shopCheck?.error ?? "", /cancel exploded/);
    assert.equal(report.seed, null);
    assert.equal(await listingCount(ctx), 0);
  } finally { await teardown(ctx); }
});

test("a cancellation refused for an on-hold order proceeds to the seed and flags a manual cancel", async () => {
  const ctx = await setup();
  try {
    ctx.printify.state.cancelMode = "fail";
    // Printify's production behavior (Jan 1, 2027): the API cancel of an
    // order in the approval window is refused (error 8501) while the
    // order sits "on-hold" — not in production, not charged — and the
    // website cancels it instantly.
    ctx.printify.state.cancelFailOrderStatus = "on-hold";
    const report = await runSetup(ctx);
    assert.equal(report.status, "completed_with_manual_cancel_required");
    assert.equal(report.seedError, null);
    assert.equal(report.shopCheck?.accepted, true);
    assert.equal(report.shopCheck?.printifyOrderId, "po_check_1");
    assert.equal(report.shopCheck?.cancelled, false);
    assert.equal(report.shopCheck?.requiresManualCancel, true);
    assert.equal(report.shopCheck?.status, "on-hold");
    assert.match(report.shopCheck?.error ?? "", /cancel exploded/);
    assert.equal(ctx.printify.state.getOrderCalls, 1);
    // The order is untouched in Printify — still on hold, awaiting the
    // manual cancel the report flags.
    assert.equal(ctx.printify.state.orders.get("po_check_1")?.status, "on-hold");
    // …and the seed ran: both tees created.
    assert.ok(report.seed);
    assert.deepEqual(report.seed.tees.map(t => [t.productId, t.status]), [
      [GROUP_TEE.productId, "created"],
      [APP_TEE.productId, "created"],
    ]);
    assert.equal(await listingCount(ctx), 2);
  } finally { await teardown(ctx); }
});

test("dry run places no order and seeds nothing", async () => {
  const ctx = await setup();
  try {
    const report = await runSetup(ctx, { dryRun: true });
    assert.equal(report.status, "dry_run_enabled");
    assert.equal(report.shopCheck, null);
    assert.equal(report.seed, null);
    assert.equal(ctx.printify.state.createCalls, 0);
    assert.equal(await listingCount(ctx), 0);
  } finally { await teardown(ctx); }
});
