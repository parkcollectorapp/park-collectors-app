import assert from "node:assert/strict";
import { test, after } from "node:test";
import { pool, type PoolClient } from "@workspace/db";
import { buildPrintifySetupStatus, performPrintifySetup } from "./printifySetup";
import { PRINTIFY_HAT, PRINTIFY_TEES } from "./printifySeed";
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
const HAT = PRINTIFY_HAT;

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
    // Shipping capture: "ok" answers the calculator normally; "empty"
    // answers with no methods at all and "throw" fails the call, both
    // sending the seed to its catalog-profiles fallback. "empty" catalog
    // mode makes the fallback find no profiles either.
    shippingMode: "ok" as "ok" | "empty" | "throw",
    catalogMode: "ok" as "ok" | "empty",
    providerShippingCalls: [] as [number, number][],
    // When the cancel fails, the order's status at the moment the setup
    // run re-fetches it (Printify's answer to a refused cancel depends on
    // where the order actually stands). Null keeps the created status.
    cancelFailOrderStatus: null as string | null,
  };
  const products: Record<string, PrintifyProduct> = {
    [GROUP_TEE.productId]: {
      id: GROUP_TEE.productId,
      title: GROUP_TEE.title,
      blueprint_id: 12,
      print_provider_id: 99,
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
      blueprint_id: 12,
      print_provider_id: 99,
      images: [{ src: "https://example.invalid/app-tee.png", is_default: true }],
      variants: [
        { id: 210, title: "Black / S", is_enabled: true },
        { id: 211, title: "Black / M", is_enabled: true },
      ],
    },
    [HAT.productId]: {
      id: HAT.productId,
      title: HAT.title,
      blueprint_id: 1735,
      print_provider_id: 99,
      images: [{ src: "https://example.invalid/trucker-hat.png", is_default: true }],
      variants: [
        // ONE variant, titled SIZE FIRST with both segments —
        // "One size / Black" is the shape the live setup run's error
        // proved out (production, Jan 1 2027): the product page shows
        // Size "One size" and Color "Black" as separate options, and
        // the API title serializes them size-first, where the seed's
        // legacy parse read the first segment as the color. The seed
        // must read the pair order-insensitively for a fallbackSize
        // product: color from the "Black" segment, size "One size".
        { id: 310, title: "One size / Black", is_enabled: true },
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
    calculateShipping: async (_shopId, request) => {
      if (state.shippingMode === "empty") return [];
      if (state.shippingMode === "throw")
        throw new PrintifyApiError(422, JSON.stringify({ errors: { address_to: ["The address is incomplete."] } }));
      return [{ id: 1, total_shipping: 339 + 200 * (request.line_items[0]?.quantity ?? 1) }];
    },
    // Catalog shipping profiles for blueprint 12 / provider 99. The US
    // profile's rates (475/240) deliberately differ from the calculator's
    // (539/200) so tests can tell which source the seed used; a CA-only
    // profile sits in front of it to prove country selection.
    getProviderShipping: async (blueprintId, printProviderId) => {
      state.providerShippingCalls.push([blueprintId, printProviderId]);
      if (state.catalogMode === "empty") return { profiles: [] };
      return {
        handling_time: { value: 3, unit: "day" },
        profiles: [
          { variant_ids: [110, 111, 112, 210, 211, 310], countries: ["CA"],
            first_item: { cost: 799, currency: "USD" }, additional_items: { cost: 300, currency: "USD" } },
          { variant_ids: [110, 111, 112, 210, 211, 310], countries: ["US"],
            first_item: { cost: 475, currency: "USD" }, additional_items: { cost: 240, currency: "USD" } },
        ],
      };
    },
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
  // `products` is returned alongside the client so a test can retitle
  // a fixture variant (e.g. the hat's) before running the setup.
  return { client, state, products };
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

test("run performs the shop check (create then cancel) and seeds both tees and the hat once", async () => {
  const ctx = await setup();
  try {
    const statusBefore = await buildPrintifySetupStatus(ctx.client,
      { tokenPresent: true, shopIdPresent: true, fulfillmentEnabled: true, dryRun: false });
    assert.equal(statusBefore.printifyConfigured, true);
    assert.deepEqual(statusBefore.products.map(p => [p.seeded, p.listingId]), [[false, null], [false, null], [false, null]]);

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
    // excluded), the hat with its single variant, and the derived
    // shipping rates.
    assert.ok(report.seed);
    assert.deepEqual(report.seed.tees.map(t => [t.productId, t.status, t.variantCount, t.shippingFirstCents, t.shippingAdditionalCents, t.shippingSource]), [
      [GROUP_TEE.productId, "created", 3, 539, 200, "calculator"],
      [APP_TEE.productId, "created", 2, 539, 200, "calculator"],
      [HAT.productId, "created", 1, 539, 200, "calculator"],
    ]);
    // The calculator answered, so the catalog fallback was never read.
    assert.deepEqual(ctx.printify.state.providerShippingCalls, []);
    const listingIds = report.seed.tees.map(t => t.listingId);
    assert.equal(new Set(listingIds).size, 3);
    const { rows: listings } = await ctx.client.query(
      "SELECT id, price, fulfillment_type FROM listings ORDER BY id");
    assert.equal(listings.length, 3);
    for (const listing of listings) {
      assert.equal(String(listing.price), "27.95");
      assert.equal(listing.fulfillment_type, "printify");
    }
    const { rows: [variantCount] } = await ctx.client.query<{ count: number }>(
      "SELECT count(*)::int AS count FROM printify_variants");
    assert.equal(variantCount!.count, 6);

    // The hat specifically: exactly one variant row, carrying the
    // "One size" label (Printify titles its variant size-first —
    // "One size / Black" — and the seed read the pair as the hat
    // config's expected color and fallback size) and the live
    // variant id; the listing notes are the one-size copy, not the
    // tees' size-picker copy.
    const hat = report.seed.tees.find(t => t.productId === HAT.productId)!;
    const { rows: hatVariants } = await ctx.client.query(
      "SELECT size, variant_id FROM printify_variants WHERE listing_id=$1", [hat.listingId]);
    assert.deepEqual(hatVariants, [{ size: "One size", variant_id: 310 }]);
    const { rows: [hatListing] } = await ctx.client.query<{ notes: string }>(
      "SELECT notes FROM listings WHERE id=$1", [hat.listingId]);
    assert.match(hatListing!.notes, /One size/);
    assert.doesNotMatch(hatListing!.notes, /Choose your size/);

    const statusAfter = await buildPrintifySetupStatus(ctx.client,
      { tokenPresent: true, shopIdPresent: true, fulfillmentEnabled: true, dryRun: false });
    assert.deepEqual(statusAfter.products.map(p => [p.seeded, p.listingId]),
      listingIds.map(id => [true, id]));
  } finally { await teardown(ctx); }
});

test("the hat also seeds when Printify titles its variant by color alone", async () => {
  const ctx = await setup();
  try {
    // The mirror image of the production title: a lone color segment
    // ("Black") must store the same variant row — size from the hat
    // config's fallbackSize.
    ctx.printify.products[HAT.productId]!.variants[0]!.title = "Black";
    const report = await runSetup(ctx);
    assert.equal(report.status, "ok");
    assert.equal(report.seedError, null);
    assert.ok(report.seed);
    const hat = report.seed.tees.find(t => t.productId === HAT.productId)!;
    assert.equal(hat.status, "created");
    assert.equal(hat.variantCount, 1);
    const { rows: hatVariants } = await ctx.client.query(
      "SELECT size, variant_id FROM printify_variants WHERE listing_id=$1", [hat.listingId]);
    assert.deepEqual(hatVariants, [{ size: "One size", variant_id: 310 }]);
  } finally { await teardown(ctx); }
});

test("the hat also seeds when Printify titles its variant color-first with both segments", async () => {
  const ctx = await setup();
  try {
    // The same pair in the tees' order ("Black / One size") must
    // store the same variant row as the size-first production title.
    ctx.printify.products[HAT.productId]!.variants[0]!.title = "Black / One size";
    const report = await runSetup(ctx);
    assert.equal(report.status, "ok");
    assert.equal(report.seedError, null);
    assert.ok(report.seed);
    const hat = report.seed.tees.find(t => t.productId === HAT.productId)!;
    assert.equal(hat.status, "created");
    assert.equal(hat.variantCount, 1);
    const { rows: hatVariants } = await ctx.client.query(
      "SELECT size, variant_id FROM printify_variants WHERE listing_id=$1", [hat.listingId]);
    assert.deepEqual(hatVariants, [{ size: "One size", variant_id: 310 }]);
  } finally { await teardown(ctx); }
});

test("the hat also seeds when Printify titles its variant by size alone", async () => {
  const ctx = await setup();
  try {
    // A lone size segment ("One size") must store the same variant
    // row — color from the hat config's expectedColor.
    ctx.printify.products[HAT.productId]!.variants[0]!.title = "One size";
    const report = await runSetup(ctx);
    assert.equal(report.status, "ok");
    assert.equal(report.seedError, null);
    assert.ok(report.seed);
    const hat = report.seed.tees.find(t => t.productId === HAT.productId)!;
    assert.equal(hat.status, "created");
    assert.equal(hat.variantCount, 1);
    const { rows: hatVariants } = await ctx.client.query(
      "SELECT size, variant_id FROM printify_variants WHERE listing_id=$1", [hat.listingId]);
    assert.deepEqual(hatVariants, [{ size: "One size", variant_id: 310 }]);
  } finally { await teardown(ctx); }
});

test("a wrong hat color in a color-first title still fails the seed validation", async () => {
  const ctx = await setup();
  try {
    // "Red / One size" carries the fallback size but not the expected
    // color, so it is NOT the accepted pair: it falls through to the
    // legacy parse and is rejected as the color "Red", after the tees
    // have seeded.
    ctx.printify.products[HAT.productId]!.variants[0]!.title = "Red / One size";
    const report = await runSetup(ctx);
    assert.equal(report.status, "seed_failed");
    assert.match(report.seedError ?? "", /variants are Red, expected only "Black"/);
    assert.equal(report.seed, null);
    assert.equal(await listingCount(ctx), 2);
  } finally { await teardown(ctx); }
});

test("a wrong hat color in a size-first title still fails the seed validation", async () => {
  const ctx = await setup();
  try {
    // "One size / Red" must not silently map either: the pair check
    // requires BOTH the expected color and the fallback size, so this
    // falls through to the legacy parse, which reads the first
    // segment as the color — and the validation rejects it.
    ctx.printify.products[HAT.productId]!.variants[0]!.title = "One size / Red";
    const report = await runSetup(ctx);
    assert.equal(report.status, "seed_failed");
    assert.match(report.seedError ?? "", /variants are One size, expected only "Black"/);
    assert.equal(report.seed, null);
    assert.equal(await listingCount(ctx), 2);
  } finally { await teardown(ctx); }
});

test("a genuinely wrong hat color still fails the seed validation", async () => {
  const ctx = await setup();
  try {
    // A lone segment that is neither the fallback size nor the
    // expected color is read as a color — and rejected with the
    // established validation message, after the tees have seeded.
    ctx.printify.products[HAT.productId]!.variants[0]!.title = "Red";
    const report = await runSetup(ctx);
    assert.equal(report.status, "seed_failed");
    assert.match(report.seedError ?? "", /variants are Red, expected only "Black"/);
    assert.equal(report.seed, null);
    assert.equal(await listingCount(ctx), 2);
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
    assert.equal(await listingCount(ctx), 3);
    const { rows: [products] } = await ctx.client.query<{ count: number }>(
      "SELECT count(*)::int AS count FROM printify_products");
    assert.equal(products!.count, 3);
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
    // …and the seed ran: both tees and the hat created.
    assert.ok(report.seed);
    assert.deepEqual(report.seed.tees.map(t => [t.productId, t.status]), [
      [GROUP_TEE.productId, "created"],
      [APP_TEE.productId, "created"],
      [HAT.productId, "created"],
    ]);
    assert.equal(await listingCount(ctx), 3);
  } finally { await teardown(ctx); }
});

test("seed falls back to catalog shipping profiles when the calculator returns no standard rate", async () => {
  const ctx = await setup();
  try {
    ctx.printify.state.shippingMode = "empty";
    const report = await runSetup(ctx);
    assert.equal(report.status, "ok");
    assert.ok(report.seed);
    // The catalog US profile's rates (475/240), not the calculator's —
    // looked up once per product via the products' blueprint/provider ids.
    assert.deepEqual(report.seed.tees.map(t => [t.productId, t.status, t.shippingFirstCents, t.shippingAdditionalCents, t.shippingSource]), [
      [GROUP_TEE.productId, "created", 475, 240, "catalog-profiles"],
      [APP_TEE.productId, "created", 475, 240, "catalog-profiles"],
      [HAT.productId, "created", 475, 240, "catalog-profiles"],
    ]);
    assert.deepEqual(ctx.printify.state.providerShippingCalls, [[12, 99], [12, 99], [1735, 99]]);
    assert.equal(await listingCount(ctx), 3);
  } finally { await teardown(ctx); }
});

test("seed falls back to catalog shipping profiles when the calculator errors", async () => {
  const ctx = await setup();
  try {
    ctx.printify.state.shippingMode = "throw";
    const report = await runSetup(ctx);
    assert.equal(report.status, "ok");
    assert.ok(report.seed);
    assert.deepEqual(report.seed.tees.map(t => [t.shippingFirstCents, t.shippingAdditionalCents, t.shippingSource]), [
      [475, 240, "catalog-profiles"],
      [475, 240, "catalog-profiles"],
      [475, 240, "catalog-profiles"],
    ]);
    assert.equal(await listingCount(ctx), 3);
  } finally { await teardown(ctx); }
});

test("seed fails loudly when neither the calculator nor the catalog profiles yield a rate", async () => {
  const ctx = await setup();
  try {
    ctx.printify.state.shippingMode = "empty";
    ctx.printify.state.catalogMode = "empty";
    const report = await runSetup(ctx);
    assert.equal(report.status, "seed_failed");
    assert.equal(report.seed, null);
    // The error names both sources and what each one said.
    assert.match(report.seedError ?? "", /no standard shipping rate/);
    assert.match(report.seedError ?? "", /calculator returned no usable standard rate \(one=null two=null\)/);
    assert.match(report.seedError ?? "", /no usable US profile among 0 catalog profiles/);
    assert.equal(await listingCount(ctx), 0);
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
