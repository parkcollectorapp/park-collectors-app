import assert from "node:assert/strict";
import { test, after } from "node:test";
import Stripe from "stripe";
import { pool } from "@workspace/db";
import { Marketplace } from "./marketplace";
import { effectiveOfferListing } from "./marketplaceOffers";
import { checkoutSelection } from "./marketplaceBundles";
import { mayAct, saleAmounts } from "./marketplacePolicy";
import { applySellerParcel, calculateShipping } from "./marketplaceShipping";
import { EasyPostLabelError, type LabelProvider } from "./easyPostLabels";
import { sellerFees } from "@workspace/api-zod/marketplace-policy";
import { enqueueMarketplaceEmails, processMarketplaceEmailQueue } from "./marketplaceEmails";
import { MARKETPLACE_CHECKOUT_OPTIONS } from "./checkoutPaymentMethods";
import { notifyCarrierDelivery } from "./orderDeliveryNotifications";
import { notificationPayload } from "./notificationPresentation";
import { notificationStillRelevant } from "./memberNotifications";

after(async () => { await pool.end(); });

test("seller pays $5 per bucket and 2.99% plus 30 cents per transaction, rounded to cents", () => {
  assert.deepEqual(saleAmounts("100.00", "10.00"), { itemCents: 10000, shippingCents: 1000, grossCents: 11000, platformFeeCents: 500, processingFeeCents: 359, feeCents: 859, netCents: 10141 });
  assert.equal(saleAmounts("24.99", "5.00").feeCents, 620);
  assert.deepEqual(sellerFees(11000, 2), { platformFeeCents: 1000, processingFeeCents: 359, feeCents: 1359, netCents: 9641 });
  assert.throws(() => saleAmounts("5", "0"), /cover/);
  for (const args of [[0, 10], [10, -1], [1.001, 0], [999999.99, 1], [NaN, 0]]) assert.throws(() => saleAmounts(args[0], args[1]));
});

test("platform fees follow category and set rules without changing processing", () => {
  for (const productCategory of ["pin", "medallion", "bucket", "sipper", "loungefly", "ears", "ice-cream-bucket"]) {
    const amounts = saleAmounts(20, 5, { productCategory });
    assert.equal(amounts.platformFeeCents, ["pin", "medallion"].includes(productCategory) ? 100 : 500);
    assert.equal(amounts.processingFeeCents, 105);
    assert.equal(amounts.netCents, 2500 - amounts.platformFeeCents - 105);
  }
  for (const itemCount of [2, 3, 4, 10]) {
    assert.equal(saleAmounts(20, 5, { productCategory: "pin", saleUnit: "set", itemCount }).platformFeeCents, 500);
  }
  assert.equal(saleAmounts(20, 5, { productCategory: "medallion", saleUnit: "set", itemCount: 4 }).platformFeeCents, 500);
  for (const itemCount of [1, 2, 3, 5]) assert.throws(() => saleAmounts(20, 5, { productCategory: "medallion", saleUnit: "set", itemCount }));
  assert.throws(() => saleAmounts(20, 5, { productCategory: "pin", itemCount: 4 }));
  assert.throws(() => saleAmounts(20, 5, { productCategory: "bucket", saleUnit: "set", itemCount: 4 }));
  assert.ok(saleAmounts(2, 0, { productCategory: "pin" }).netCents > 0, "single pins must not inherit the old $5 minimum");
});

test("order actions reject outsiders, early release, seller delivery confirmation, and buyer refunds", () => {
  const order = { buyer_id: "buyer", seller_id: "seller", state: "paid" };
  assert.throws(() => mayAct(order, "intruder", false, "verify"));
  assert.throws(() => mayAct(order, "owner", true, "release"));
  assert.throws(() => mayAct({ ...order, state: "shipped" }, "seller", false, "receive"));
  assert.throws(() => mayAct(order, "buyer", false, "refund"));
  mayAct(order, "seller", false, "ship");
  mayAct(order, "buyer", false, "receive");
  mayAct({...order,state:"delivered"}, "buyer", false, "receive");
  mayAct(order, "buyer", false, "report_issue");
  assert.throws(() => mayAct(order,"seller",false,"report_issue"));
  assert.throws(() => mayAct(order,"buyer",false,"resolve_issue"));
  const guestOrder = { ...order, buyer_id: null };
  mayAct(guestOrder, "seller", false, "ship");
  assert.throws(() => mayAct(guestOrder, "buyer", false, "receive"));
  assert.throws(() => mayAct(guestOrder, "intruder", false, "ship"));
  assert.throws(() => mayAct(guestOrder, "seller", false, "receive"));
});

test("isolated PostgreSQL marketplace lifecycle: checkout, signed payment, shipment, delivery, one transfer, refunds and cancellation", async () => {
  const client = await pool.connect();
  const tables = ["collector_profiles", "buckets", "listings", "marketplace_offers", "seller_payout_accounts", "seller_shipping_profiles", "marketplace_orders", "cancellation_fee_allocations", "bucket_states", "catalog_design_members", "marketplace_email_deliveries", "member_notification_events", "order_delivery_issues", "seller_reviews"];
  const printifyTables = ["printify_products", "printify_variants", "printify_orders"];
  const { rows: [before] } = await client.query("SELECT count(*)::int AS profiles FROM public.collector_profiles");
  const originalAdminEmail = process.env.POPCORN_ADMIN_EMAIL;
  const sessions = new Map<string, Record<string, unknown>>();
  const transfers: { id: string; amount: number; destination: string; reversed: boolean; metadata: { marketplaceOrderId: string } }[] = [];
  let refundCount = 0, payoutReady = true;
  let stripeRefundRows: Array<{ id: string; status: string; amount: number }> = [];
  const stripe = {
    v2: { core: { accounts: { retrieve: async () => ({
      configuration: { recipient: { capabilities: { stripe_balance: {
        payouts: { status: payoutReady ? "active" : "pending" },
        stripe_transfers: { status: payoutReady ? "active" : "pending" },
      } } } },
    }) } } },
    accounts: { retrieve: async (id: string | null) => id ? { details_submitted: true, payouts_enabled: payoutReady, capabilities: { transfers: payoutReady ? "active" : "pending" } }
      : { country: "US", settings: { payouts: { schedule: { interval: "manual" } } } } },
    checkout: { sessions: {
      create: async (params: { ui_mode?: string; excluded_payment_method_types?: string[]; client_reference_id: string; metadata: { marketplaceOrderId: string }; payment_intent_data: { transfer_group: string; shipping: unknown }; line_items: Array<{ quantity?:number; price_data: { unit_amount: number; product_data: { name: string } } }> }) => {
        assert.equal(params.ui_mode, "hosted_page");
        assert.equal("allowed_payment_method_types" in params, false, "Dashboard methods must not be restricted to cards");
        assert.equal("payment_method_types" in params, false);
        assert.deepEqual(params.excluded_payment_method_types, MARKETPLACE_CHECKOUT_OPTIONS.excluded_payment_method_types);
        assert.equal(params.payment_intent_data.transfer_group, params.metadata.marketplaceOrderId);
        assert.ok(params.line_items.length>=2, "buyer sees items and shipping, never seller fees");
        assert.ok(params.line_items.at(-1)!.price_data.product_data.name.startsWith("Shipping"));
        const id = `cs_test_${sessions.size + 1}`;
        const session = { id, client_reference_id: params.client_reference_id, metadata: params.metadata,
          status: "open", payment_status: "unpaid", currency: "usd", mode: "payment",
          amount_total: params.line_items.reduce((total, line) => total + line.price_data.unit_amount*(line.quantity??1), 0),
          url: `https://checkout.stripe.com/c/pay/${id}`, payment_intent: `pi_${id}`,
          collected_information: { shipping_details: params.payment_intent_data.shipping },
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
    charges: { retrieve: async (id: string) => ({ id, paid: true, refunded: false, disputed: false, amount_refunded: 0,
      amount:[...sessions.values()].find(s=>`ch_${s.payment_intent}`===id)?.amount_total??11000 }) },
    transfers: {
      list: async ({ transfer_group }: { transfer_group: string }) => ({ data: transfers.filter(t => t.metadata.marketplaceOrderId === transfer_group) }),
      create: async (params: { amount: number; destination: string; source_transaction: string; metadata: { marketplaceOrderId: string } }) => {
        assert.ok(params.source_transaction.startsWith("ch_"));
        const transfer = { ...params, currency: "usd", id: `tr_${transfers.length + 1}`, reversed: false }; transfers.push(transfer); return transfer;
      },
    },
    refunds: { list: async () => ({ data: stripeRefundRows }), create: async () => { refundCount++; return { id: "re_test", status: "succeeded", amount: 11000 }; } },
  } as unknown as Stripe;
  try {
    for (const table of tables) await client.query(`CREATE TEMP TABLE ${table} (LIKE public.${table} INCLUDING DEFAULTS INCLUDING CONSTRAINTS INCLUDING INDEXES)`);
    await client.query("SET search_path TO pg_temp,public");
    await client.query(`ALTER TABLE pg_temp.listings
      ALTER COLUMN photo_source SET DEFAULT 'upload',
      ALTER COLUMN photo_ids SET DEFAULT '["11111111-1111-4111-8111-111111111111"]'::jsonb`);
    // Reconcile consults printify_orders for every order (isPrintifyOrder)
    // and the auto-release sweep joins and counts it, so the isolated
    // schema needs the Printify tables too. The test database may predate
    // the Printify initializer, so — exactly as in
    // printifyFulfillment.test.ts — they are created with explicit DDL
    // rather than LIKE public.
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
      ('buyer','Fixture Buyer','fixture-buyer@example.invalid','fixture',true),
      ('seller','Fixture Seller','fixture-seller@example.invalid','fixture',true),
      ('admin-owner','Fixture Owner','fixture-owner@example.invalid','fixture',true)`);
    process.env.POPCORN_ADMIN_EMAIL = "fixture-owner@example.invalid";
    await client.query("INSERT INTO buckets (id,name,year,destination,park) VALUES ('fixture','Not real catalog data',2026,'Fixture','Fixture')");
    await client.query("INSERT INTO buckets (id,name,year,destination,park) VALUES ('fixture-canonical','Not real canonical data',2025,'Fixture','Fixture')");
    await client.query("INSERT INTO catalog_design_members (release_id,canonical_id,confirmed_by) VALUES ('fixture','fixture-canonical','fixture-owner')");
    await client.query("INSERT INTO seller_payout_accounts (member_id,stripe_account_id) VALUES ('seller','acct_fixture')");
    await client.query(`INSERT INTO seller_shipping_profiles(member_id,return_address,parcel)
      VALUES('seller',$1::jsonb,$2::jsonb)`, [
      JSON.stringify({ name: "Fixture Seller", line1: "Test address", city: "Atlanta", state: "GA", postalCode: "30301", country: "US" }),
      JSON.stringify({ weightOz: 64, length: 14, width: 12, height: 12 }),
    ]);
    for (const id of [1,2,3,4,5,6]) await client.query("INSERT INTO listings (id,bucket_id,member_id,type,price,shipping_price,seller_zip,condition,review_status) VALUES ($1,'fixture','seller','sale',100,0,'30301','Fixture','approved')", [id]);
    // A non-catalog reseller item follows exactly the same protected order lifecycle.
    await client.query("UPDATE listings SET bucket_id=NULL,product_category='pin',item_title='Fixture collectible pin' WHERE id=1");
    await client.query("UPDATE listings SET bucket_id=NULL,product_category='medallion',item_title='Fixture Medallion set',sale_unit='set',item_count=4 WHERE id=4");
    const noLabelProvider: LabelProvider = {
      create: async () => { throw new EasyPostLabelError("Automated label flow disabled in this test.", true); },
      retrieve: async () => { throw new Error("not used"); },
      buy: async () => { throw new Error("not used"); },
    };
    const market = new Marketplace(client, stripe, noLabelProvider);
    const address = { name: "Fixture Buyer", line1: "Test address", city: "Beverly Hills", state: "CA", postalCode: "90210", country: "US" };
    const checkoutFor = async (id: number, buyer: string) => {
      const selection = await checkoutSelection(client, id, buyer, undefined, false);
      const profile = await market.shippingProfile(selection.listing.member_id);
      const quoteListing = applySellerParcel(selection.listing, selection.rows, profile.parcel);
      const { quoteToken } = await calculateShipping(quoteListing, buyer, address.postalCode, "US", {
        apiKey: "fixture_not_a_real_key", fetch: (async () => new Response(JSON.stringify({ rates: [{ rate: "10.00", currency: "USD", carrier: "Fixture", service: "Ground" }] }))) as typeof fetch,
      });
      const link = await market.checkout(id, buyer, "https://example.invalid", { quoteToken, address });
      const saved = (await client.query("SELECT quantity FROM marketplace_orders WHERE listing_id=$1 AND buyer_id=$2 ORDER BY created_at DESC LIMIT 1", [id, buyer])).rows[0];
      assert.equal(saved.quantity, selection.listing.item_count ?? 1, "snapshot actual items, including sets, for sales rankings");
      return link;
    };
    assert.equal((await market.payoutStatus("seller")).ready, true);
    for (const reviewStatus of ["pending", "rejected"]) {
      await client.query("UPDATE listings SET review_status=$1 WHERE id=1", [reviewStatus]);
      await assert.rejects(checkoutFor(1, "buyer"), /owner approval/);
      assert.equal(sessions.size, 0, "no Stripe Checkout session for unapproved listings");
      assert.equal((await client.query("SELECT count(*)::int AS n FROM marketplace_orders")).rows[0].n, 0);
    }
    await client.query("UPDATE listings SET review_status='approved' WHERE id=1");
    payoutReady = false;
    await assert.rejects(checkoutFor(1, "buyer"), /onboarding/);
    payoutReady = true;
    await assert.rejects(checkoutFor(1, "seller"), /own listing/);
    const checkout = await checkoutFor(1, "buyer");
    assert.match(checkout.url, /^https:\/\/checkout.stripe.com\//);
    let { rows: [order] } = await client.query("SELECT * FROM marketplace_orders WHERE listing_id=1");
    assert.equal(order.state, "listed");
    assert.equal(order.quantity, 1);
    assert.equal(order.bucket_id, "item-1");
    assert.equal(order.bucket_name, "Fixture collectible pin");
    assert.equal(order.gross_cents, 11000); assert.equal(order.platform_fee_cents, 100); assert.equal(order.processing_fee_cents, 359);
    assert.equal(order.fee_cents, 459); assert.equal(order.net_cents, 10541);
    assert.equal(order.shipping_quote.estimated, false);
    await client.query("UPDATE listings SET seller_zip='10001' WHERE id=6");
    await assert.rejects(checkoutFor(6,"buyer"),/return ZIP/);
    await client.query("UPDATE listings SET seller_zip='30301' WHERE id=6");
    assert.equal((await client.query(`SELECT count(*)::int AS n FROM marketplace_email_deliveries
      WHERE order_id=$1 AND recipient_role='owner'`, [order.id])).rows[0].n, 0, "checkout alone does not notify owners");
    await checkoutFor(1, "buyer"); // same shipping/address safely resumes the same Checkout session
    assert.equal(sessions.size, 1);
    await assert.rejects(checkoutFor(1, "someone-else"), /reserved|sold/);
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
    const ownerEmails = (await client.query(`SELECT * FROM marketplace_email_deliveries
      WHERE order_id=$1 AND event='paid' AND recipient_role='owner'`, [order.id])).rows;
    assert.equal(ownerEmails.length, 1, "a durable owner email is queued for the configured owner");
    assert.match(ownerEmails[0].message.subject, /New Marketplace purchase/);
    assert.match(ownerEmails[0].message.text, /Buyer: Fixture Buyer[\s\S]*Seller: Fixture Seller/);
    const ownerEvent = (await client.query(`SELECT * FROM member_notification_events
      WHERE kind='owner_marketplace_purchase' AND member_id='admin-owner' AND source_id=$1`, [order.id])).rows[0];
    assert.ok(ownerEvent, "owner inbox notification is created only after payment verification");
    assert.equal(notificationPayload(ownerEvent).url, "/admin");
    const ownerInboxStillRelevant = await notificationStillRelevant(client, ownerEvent);
    assert.equal(ownerInboxStillRelevant, true);
    assert.equal(order.fulfillment_policy, "ship-five-days-v1");
    assert.equal(order.ship_by!.getTime() - order.paid_at!.getTime(), 120 * 3600000);
    assert.equal(transfers.length, 0);
    await assert.rejects(
      market.act(order.id, "seller", false, "archive_external"),
      /Owner access is required/,
    );
    await market.act(order.id, "owner", true, "archive_external");
    const archivedExternally = (await client.query(
      "SELECT state,transfer_id,released_at,manual_archived_at,manual_archived_by FROM marketplace_orders WHERE id=$1",
      [order.id],
    )).rows[0];
    assert.equal(archivedExternally.state, "paid");
    assert.equal(archivedExternally.transfer_id, null);
    assert.equal(archivedExternally.released_at, null);
    assert.ok(archivedExternally.manual_archived_at);
    assert.equal(archivedExternally.manual_archived_by, "owner");
    assert.equal(transfers.length, 0, "external archiving never triggers a Stripe transfer");
    await market.act(order.id, "owner", true, "restore_external_archive");
    assert.equal((await market.order(order.id)).manual_archived_at, null, "the owner can restore an externally archived order");
    await client.query(`UPDATE marketplace_orders SET ship_by=now()-interval '1 hour',
      cancellation_reason='shipping_deadline',deadline_retry_at=now()+interval '15 minutes',
      deadline_error='Refund could not be confirmed; retry or owner review is required.'
      WHERE id=$1`, [order.id]);
    await assert.rejects(
      market.act(order.id, "buyer", false, "restore_deadline", undefined, undefined, { extensionDays: 10 }),
      /Owner access is required/,
    );
    stripeRefundRows = [{ id: "re_pending_fixture", status: "pending", amount: order.gross_cents }];
    await assert.rejects(
      market.act(order.id, "owner", true, "restore_deadline", undefined, undefined, { extensionDays: 10 }),
      /pending or complete/,
    );
    assert.equal((await market.order(order.id)).cancellation_reason, "shipping_deadline", "pending Stripe refunds must not be overridden");
    stripeRefundRows = [];
    await market.act(order.id, "owner", true, "restore_deadline", undefined, undefined, { extensionDays: 10 });
    order = await market.order(order.id);
    assert.equal(order.state, "paid");
    assert.equal(order.cancellation_reason, null);
    const restoredDeadline = (await client.query("SELECT ship_by,deadline_retry_at,deadline_error FROM marketplace_orders WHERE id=$1", [order.id])).rows[0];
    assert.equal(restoredDeadline.deadline_error, null);
    assert.equal(restoredDeadline.deadline_retry_at, null);
    assert.ok(new Date(restoredDeadline.ship_by).getTime() - Date.now() > 9 * 24 * 60 * 60 * 1000);
    assert.equal(refundCount, 0, "restoring does not create a refund or payout");
    assert.equal(await notifyCarrierDelivery(client,order.id,{status:"in_transit",testMode:false}),false);
    assert.equal(await notifyCarrierDelivery(client,order.id,{status:"delivered",testMode:true}),false);
    assert.equal(await notifyCarrierDelivery(client,order.id,{status:"delivered",testMode:false}),true);
    assert.equal(await notifyCarrierDelivery(client,order.id,{status:"delivered",testMode:false}),false);
    assert.equal((await market.order(order.id)).state,"paid","carrier scans never change acceptance or transfer funds");
    assert.equal((await client.query("SELECT * FROM marketplace_email_deliveries WHERE order_id=$1 AND event='delivery_review'",[order.id])).rowCount,1);
    assert.equal((await client.query("SELECT * FROM member_notification_events WHERE kind='order_delivery' AND source_id=$1",[order.id])).rowCount,1);
    await assert.rejects(market.act(order.id,"seller",false,"report_issue",undefined,undefined,{issueCategory:"damage",issueDetails:"Damaged"}),/not allowed/);
    await assert.rejects(market.act(order.id,"buyer",false,"report_issue",undefined,undefined,{issueCategory:"damage",issueDetails:" "}),/Describe/);
    await market.act(order.id,"buyer",false,"report_issue",undefined,undefined,{issueCategory:"damage",issueDetails:"Item arrived damaged"});
    await assert.rejects(market.act(order.id,"buyer",false,"receive"),/on hold/);
    assert.equal(transfers.length,0);
    await assert.rejects(market.act(order.id,"buyer",false,"resolve_issue",undefined,undefined,{issueDetails:"No longer damaged"}),/not allowed/);
    await market.act(order.id,"owner",true,"resolve_issue",undefined,undefined,{issueDetails:"Buyer and seller agreed a resolution"});
    assert.equal(transfers.length,0,"resolution is not acceptance or a transfer");
    await assert.rejects(market.act(order.id, "owner", true, "release"), /not allowed/);
    await assert.rejects(market.act(order.id, "seller", false, "ship", "", ""), /required/);
    await client.query("UPDATE marketplace_orders SET ship_by=now()-interval '1 hour' WHERE id=$1", [order.id]);
    await market.act(order.id, "seller", false, "ship", "USPS", "TEST-TRACKING");
    assert.equal((await market.order(order.id)).state, "shipped");
    assert.equal(refundCount, 0, "a passed ship-by target neither blocks shipping nor triggers a refund");
    await market.act(order.id, "buyer", false, "receive");
    assert.equal((await market.order(order.id)).state, "released");
    assert.equal((await client.query("SELECT * FROM bucket_states")).rowCount, 0, "delivered non-catalog pins must not enter collections");
    assert.equal(transfers.length, 1); assert.equal(transfers[0].amount, 10541);
    await assert.rejects(market.act(order.id, "buyer", false, "receive"), /not allowed/);
    assert.equal(transfers.length, 1);

    await checkoutFor(2, "buyer");
    assert.equal((await client.query("SELECT * FROM marketplace_email_deliveries WHERE event='paid' AND order_id<>$1", [order.id])).rowCount, 0, "starting checkout must not send a purchase confirmation");
    let { rows: [refundOrder] } = await client.query("SELECT * FROM marketplace_orders WHERE listing_id=2");
    const paid2 = sessions.get(refundOrder.checkout_session_id)!; paid2.status = "complete"; paid2.payment_status = "paid";
    await market.act(refundOrder.id, "buyer", false, "verify");
    await market.act(refundOrder.id, "owner", true, "refund");
    refundOrder = await market.order(refundOrder.id);
    assert.equal(refundOrder.state, "refunded"); assert.equal(refundCount, 1);
    assert.equal(transfers.length, 1);

    await checkoutFor(3, "buyer");
    const { rows: [cancel] } = await client.query("SELECT * FROM marketplace_orders WHERE listing_id=3");
    await market.act(cancel.id, "buyer", false, "cancel");
    assert.equal((await client.query("SELECT * FROM marketplace_email_deliveries WHERE order_id=$1", [cancel.id])).rowCount, 0, "unpaid canceled checkout must not send sale emails");
    assert.equal((await market.order(cancel.id)).state, "canceled");
    assert.equal((await client.query("SELECT status FROM listings WHERE id=3")).rows[0].status, "listed");

    // Owner confirmation and transfer are deliberately distinct steps.
    await checkoutFor(4, "buyer");
    const { rows: [manual] } = await client.query("SELECT * FROM marketplace_orders WHERE listing_id=4");
    assert.equal(manual.platform_fee_cents, 500);
    const paid4 = sessions.get(manual.checkout_session_id)!; paid4.status = "complete"; paid4.payment_status = "paid";
    await market.act(manual.id, "buyer", false, "verify");
    await market.act(manual.id, "seller", false, "ship", "UPS", "TEST-OWNER");
    await market.act(manual.id, "owner", true, "confirm_delivery");
    assert.equal((await market.order(manual.id)).state, "delivered");
    assert.equal(transfers.length, 1);
    const { rows: [ownerReceipt] } = await client.query("SELECT delivered_at,delivery_confirmed_by FROM marketplace_orders WHERE id=$1", [manual.id]);
    assert.equal(ownerReceipt.delivery_confirmed_by, "owner");
    await market.act(manual.id, "buyer", false, "receive");
    const { rows: [buyerReceipt] } = await client.query("SELECT delivered_at,delivery_confirmed_by FROM marketplace_orders WHERE id=$1", [manual.id]);
    assert.equal(buyerReceipt.delivery_confirmed_by, "buyer");
    assert.deepEqual(buyerReceipt.delivered_at, ownerReceipt.delivered_at);
    assert.equal(transfers.length, 2);

    // A catalog bucket adds exactly its canonical design only on confirmed delivery.
    await checkoutFor(5, "buyer");
    const { rows: [catalogOrder] } = await client.query("SELECT * FROM marketplace_orders WHERE listing_id=5");
    const paid5 = sessions.get(catalogOrder.checkout_session_id)!; paid5.status = "complete"; paid5.payment_status = "paid";
    await market.act(catalogOrder.id, "buyer", false, "verify");
    assert.equal((await client.query("SELECT * FROM bucket_states")).rowCount, 0, "payment alone is not ownership");
    await market.act(catalogOrder.id, "seller", false, "ship", "USPS", "TEST-CATALOG");
    assert.equal((await client.query("SELECT * FROM bucket_states")).rowCount, 0, "shipment alone is not ownership");
    await market.act(catalogOrder.id, "owner", true, "confirm_delivery");
    await market.act(catalogOrder.id,"buyer",false,"report_issue",undefined,undefined,{issueCategory:"description",issueDetails:"Not as described"});
    const transfersBeforeHold=transfers.length;
    await assert.rejects(market.act(catalogOrder.id,"owner",true,"release"),/on hold/);
    await assert.rejects(market.act(catalogOrder.id,"buyer",false,"receive"),/on hold/);
    assert.equal(transfers.length,transfersBeforeHold);
    await market.act(catalogOrder.id,"owner",true,"resolve_issue",undefined,undefined,{issueDetails:"Resolved with buyer"});
    const added = (await client.query("SELECT * FROM bucket_states")).rows;
    assert.equal(added.length, 1);
    assert.equal(added[0].member_id, "buyer");
    assert.equal(added[0].bucket_id, "fixture-canonical");
    assert.equal(added[0].owned, true);
    await market.act(catalogOrder.id, "owner", true, "release");

    // Another purchase updates ownership without duplicating or destroying details.
    await client.query(`UPDATE bucket_states SET owned=false,wishlisted=true,purchase_price=12.34,
      purchase_location='Saved location',memory='Saved memory' WHERE member_id='buyer'`);
    await checkoutFor(6, "buyer");
    const { rows: [repeat] } = await client.query("SELECT * FROM marketplace_orders WHERE listing_id=6");
    const paid6 = sessions.get(repeat.checkout_session_id)!; paid6.status = "complete"; paid6.payment_status = "paid";
    await market.act(repeat.id, "buyer", false, "verify");
    // Reproduce the live bug: label/tracking exists, seller forgot Mark shipped.
    await client.query("UPDATE marketplace_orders SET carrier='USPS',tracking_number='TEST-REPEAT',label_state='purchased' WHERE id=$1",[repeat.id]);
    assert.equal((await market.order(repeat.id)).state,"paid");
    assert.equal((await client.query("SELECT * FROM marketplace_email_deliveries WHERE order_id=$1", [repeat.id])).rowCount, 3,
      "buyer, seller and owner each receive one paid-order email");

    // Failure writing the collection must roll back delivery as well.
    await client.query("ALTER TABLE bucket_states ADD CONSTRAINT fixture_ownership_failure CHECK (owned=false) NOT VALID");
    await assert.rejects(market.act(repeat.id, "buyer", false, "receive"), /fixture_ownership_failure/);
    assert.equal((await market.order(repeat.id)).state, "paid");
    assert.equal((await client.query("SELECT * FROM marketplace_email_deliveries WHERE order_id=$1 AND event='delivered'", [repeat.id])).rowCount, 0);
    assert.equal((await client.query("SELECT owned FROM bucket_states")).rows[0].owned, false);
    await client.query("ALTER TABLE bucket_states DROP CONSTRAINT fixture_ownership_failure");

    // Ownership is tied to delivery, even if Stripe cannot release the payout.
    payoutReady = false;
    await assert.rejects(market.act(repeat.id, "buyer", false, "receive"), /payout account is not ready/);
    assert.equal((await market.order(repeat.id)).state, "delivered");
    assert.equal((await client.query("SELECT * FROM marketplace_email_deliveries WHERE order_id=$1 AND event='delivered'", [repeat.id])).rowCount, 2, "delivery emails survive a failed payout");
    const preserved = (await client.query("SELECT * FROM bucket_states")).rows;
    assert.equal(preserved.length, 1);
    assert.equal(preserved[0].owned, true);
    assert.equal(preserved[0].wishlisted, true);
    assert.equal(preserved[0].purchase_price, "12.34");
    assert.equal(preserved[0].purchase_location, "Saved location");
    assert.equal(preserved[0].memory, "Saved memory");
    payoutReady = true;
    const originalDeliveredAt=(await client.query("SELECT delivered_at FROM marketplace_orders WHERE id=$1",[repeat.id])).rows[0].delivered_at as Date;
    await market.act(repeat.id, "buyer", false, "receive");
    assert.equal(((await client.query("SELECT delivered_at FROM marketplace_orders WHERE id=$1",[repeat.id])).rows[0].delivered_at as Date).getTime(),originalDeliveredAt.getTime(),"buyer payout retry preserves receipt date");
    assert.equal((await client.query("SELECT * FROM bucket_states")).rowCount, 1);

    // Repeated provider callbacks and queue attempts cannot duplicate messages.
    await market.act(order.id, "buyer", false, "verify");
    for (const event of ["paid", "shipped", "delivered"] as const) await enqueueMarketplaceEmails(client, order.id, event);
    const firstOrderMail = (await client.query("SELECT * FROM marketplace_email_deliveries WHERE order_id=$1", [order.id])).rows;
    assert.equal(firstOrderMail.length, 12, "six lifecycle emails, one owner purchase email, one delivery-review invitation and four issue updates");
    assert.match(firstOrderMail.find(row => row.event === "paid" && row.recipient_role === "seller").message.subject, /You made a sale!/);
    assert.match(firstOrderMail.find(row => row.event === "shipped" && row.recipient_role === "buyer").message.text, /USPS[\s\S]*TEST-TRACKING/);
    assert.doesNotMatch(firstOrderMail.find(row => row.event === "delivered" && row.recipient_role === "buyer").message.text, /added to your collection/, "non-catalog merchandise must not claim collection ownership");
    const sent: string[] = [];
    const send = async (email: string, _message: unknown, key: string) => {
      assert.match(email, /^fixture-(buyer|seller|owner)@example\.invalid$/);
      assert.ok(!sent.includes(key));
      sent.push(key);
      return `email-fixture-${sent.length}`;
    };
    for (let batch = 0; batch < 4; batch++) await processMarketplaceEmailQueue(client, send);
    assert.equal(sent.length, (await client.query("SELECT * FROM marketplace_email_deliveries")).rowCount);
    assert.equal((await client.query("SELECT * FROM marketplace_email_deliveries WHERE status<>'sent'")).rowCount, 0);
    // Negotiated prices must reach both the signed shipping quote and Checkout.
    await client.query(`INSERT INTO listings(id,bucket_id,member_id,type,price,seller_zip,condition,review_status)
      VALUES(7,'fixture','seller','sale',100,'30301','Good','approved')`);
    await client.query(`INSERT INTO marketplace_offers(listing_id,buyer_id,seller_id,amount_cents,listing_price,proposer_id,status)
      VALUES(7,'buyer','seller',7500,'100.00','seller','accepted')`);
    const raw = (await client.query("SELECT * FROM listings WHERE id=7")).rows[0];
    const negotiated = await effectiveOfferListing(client,raw,"buyer");
    const offerSelection=await checkoutSelection(client,7,"buyer",undefined,false);
    assert.equal(offerSelection.listing.price,negotiated.price);
    const sellerShipping=await market.shippingProfile(offerSelection.listing.member_id);
    const offeredQuote = await calculateShipping(applySellerParcel(offerSelection.listing,offerSelection.rows,sellerShipping.parcel),"buyer","90210","US",{apiKey:""});
    await market.checkout(7,"buyer","https://example.invalid",{quoteToken:offeredQuote.quoteToken,address});
    const offerOrder = (await client.query("SELECT * FROM marketplace_orders WHERE listing_id=7")).rows[0];
    assert.equal(offerOrder.item_cents,7500);
    assert.equal(sessions.get(offerOrder.checkout_session_id)!.amount_total,7500+offeredQuote.shippingCents);
    assert.equal(Number((await client.query("SELECT price FROM listings WHERE id=7")).rows[0].price),100);
    // A same-seller bundle is one payment/shipment with immutable item snapshots.
    for (const id of [8,9,10,11,12]) await client.query(`INSERT INTO listings
      (id,bucket_id,member_id,type,price,seller_zip,condition,review_status)
      VALUES($1,'fixture','seller','sale',60,'30301','Good','approved')`,[id]);
    const selection=await checkoutSelection(client,8,"buyer",[8,9,10]);
    const bundleShipping=await market.shippingProfile(selection.listing.member_id);
    const bundleQuote=await calculateShipping(applySellerParcel(selection.listing,selection.rows,bundleShipping.parcel),"buyer","90210","US",{
      apiKey:"fixture",fetch:(async()=>new Response(JSON.stringify({rates:[{rate:"20.00",currency:"USD",carrier:"Fixture",service:"Ground"}]}))) as typeof fetch,
    });
    await assert.rejects(()=>market.checkout(8,"buyer","https://example.invalid",{
      quoteToken:bundleQuote.quoteToken,address,listingIds:[8,9],
    }),/quote/i,"cannot reuse a three-item quote for a different bundle");
    await market.checkout(8,"buyer","https://example.invalid",{quoteToken:bundleQuote.quoteToken,address,listingIds:[8,9,10]});
    const bundleOrder=(await client.query("SELECT * FROM marketplace_orders WHERE listing_id=8")).rows[0];
    assert.equal(bundleOrder.item_cents,18000);assert.equal(bundleOrder.gross_cents,20000);
    assert.equal(bundleOrder.platform_fee_cents,1200);assert.equal(bundleOrder.bundle_discount_cents,300);
    assert.equal(bundleOrder.processing_fee_cents,628);assert.equal(bundleOrder.net_cents,18172);
    assert.equal(bundleOrder.bundle_items.length,3);
    assert.equal((await client.query("SELECT 1 FROM listings WHERE id IN(8,9,10) AND status='reserved'")).rowCount,3);
    await assert.rejects(()=>checkoutFor(9,"seller"),/own listing/);
    const bundleSession=sessions.get(bundleOrder.checkout_session_id)!;
    bundleSession.status="complete";bundleSession.payment_status="paid";
    await market.act(bundleOrder.id,"buyer",false,"verify");
    assert.equal((await client.query("SELECT 1 FROM listings WHERE id IN(8,9,10) AND status='sold'")).rowCount,3);
    await market.act(bundleOrder.id,"seller",false,"ship","USPS","BUNDLE-TRACKING");
    await market.act(bundleOrder.id,"buyer",false,"receive");
    assert.equal((await market.order(bundleOrder.id)).state,"released");
    assert.equal(transfers.at(-1)!.amount,18172);
    assert.equal((await client.query("SELECT 1 FROM bucket_states WHERE member_id='buyer' AND bucket_id='fixture-canonical' AND owned=true")).rowCount,1,
      "multiple copies of one design do not duplicate collection entries");
    // Unpaid bundle cancellation restores every selected listing.
    const pair=await checkoutSelection(client,11,"buyer",[11,12]);
    const pairProfile=await market.shippingProfile(pair.listing.member_id);
    const pairQuote=await calculateShipping(applySellerParcel(pair.listing,pair.rows,pairProfile.parcel),"buyer","90210","US",{apiKey:""});
    await market.checkout(11,"buyer","https://example.invalid",{quoteToken:pairQuote.quoteToken,address,listingIds:[11,12]});
    const pairOrder=(await client.query("SELECT * FROM marketplace_orders WHERE listing_id=11")).rows[0];
    assert.equal(pairOrder.bundle_discount_cents,0);
    await market.expirePendingCheckoutForListingPriceChange(pairOrder.id);
    assert.equal(sessions.get(pairOrder.checkout_session_id)!.status,"expired");
    assert.equal((await client.query("SELECT state FROM marketplace_orders WHERE id=$1",[pairOrder.id])).rows[0].state,"canceled");
    assert.equal((await client.query("SELECT 1 FROM listings WHERE id IN(11,12) AND status='listed'")).rowCount,2);
    // Partial-stock orders reserve only their chosen units; retries cannot
    // reserve again, and canceling one buyer restores only that buyer's stock.
    await client.query(`INSERT INTO collector_profiles(id,name,email,phone,group_confirmed)
      VALUES('buyer-two','Second Buyer','fixture-buyer-two@example.invalid','fixture',true)`);
    await client.query(`INSERT INTO listings(id,bucket_id,member_id,type,price,seller_zip,condition,review_status,quantity_available)
      VALUES(13,'fixture','seller','sale',60,'30301','Good','approved',3)`);
    const stockSelection=await checkoutSelection(client,13,"buyer",undefined,false,{"13":2});
    const stockProfile=await market.shippingProfile(stockSelection.listing.member_id);
    const stockQuote=await calculateShipping(applySellerParcel(stockSelection.listing,stockSelection.rows,stockProfile.parcel,{"13":2}),"buyer","90210","US",{
      apiKey:"fixture",fetch:(async()=>new Response(JSON.stringify({rates:[{rate:"20.00",currency:"USD",carrier:"Fixture",service:"Ground"}]}))) as typeof fetch,
    });
    const stockInput={quoteToken:stockQuote.quoteToken,address,quantities:{"13":2}};
    await market.checkout(13,"buyer","https://example.invalid",stockInput);
    let stock=(await client.query("SELECT * FROM listings WHERE id=13")).rows[0];
    assert.equal(stock.quantity_available,1);assert.equal(stock.status,"listed");
    await market.checkout(13,"buyer","https://example.invalid",stockInput);
    assert.equal((await client.query("SELECT quantity_available FROM listings WHERE id=13")).rows[0].quantity_available,1);
    const otherStock=await checkoutSelection(client,13,"buyer-two",undefined,false,{"13":2});
    const oversizeProfile=await market.shippingProfile(otherStock.listing.member_id);
    const oversizedQuote=await calculateShipping(applySellerParcel(otherStock.listing,otherStock.rows,oversizeProfile.parcel,{"13":2}),"buyer-two","90210","US",{apiKey:""});
    await assert.rejects(()=>market.checkout(13,"buyer-two","https://example.invalid",{
      quoteToken:oversizedQuote.quoteToken,address,quantities:{"13":2},
    }),/quantity.*available/);
    await checkoutFor(13,"buyer-two");
    stock=(await client.query("SELECT * FROM listings WHERE id=13")).rows[0];
    assert.equal(stock.quantity_available,0);assert.equal(stock.status,"reserved");
    const stockOrder=(await client.query("SELECT * FROM marketplace_orders WHERE listing_id=13 AND buyer_id='buyer'")).rows[0];
    const stockSession=sessions.get(stockOrder.checkout_session_id)!;
    assert.equal(stockSession.amount_total,14000);
    stockSession.status="complete";stockSession.payment_status="paid";
    await market.act(stockOrder.id,"buyer",false,"verify");
    const remainingOrder=(await client.query("SELECT * FROM marketplace_orders WHERE listing_id=13 AND buyer_id='buyer-two'")).rows[0];
    await market.act(remainingOrder.id,"buyer-two",false,"cancel");
    stock=(await client.query("SELECT * FROM listings WHERE id=13")).rows[0];
    assert.equal(stock.quantity_available,1);assert.equal(stock.status,"listed");
    await market.processEvent({type:"checkout.session.expired",data:{object:sessions.get(remainingOrder.checkout_session_id)}} as unknown as Stripe.Event);
    assert.equal((await client.query("SELECT quantity_available FROM listings WHERE id=13")).rows[0].quantity_available,1,"duplicate expiration does not restore stock twice");
    await market.act(stockOrder.id,"seller",false,"ship","USPS","MULTI-UNIT");
    await market.act(stockOrder.id,"buyer",false,"receive");
    assert.equal((await market.order(stockOrder.id)).state,"released");
    assert.equal((await client.query("SELECT quantity_available FROM listings WHERE id=13")).rows[0].quantity_available,1,"shipment and payout must not consume stock again");
    // A negotiated bundle total must reach the immutable order and Stripe session exactly.
    await client.query(`INSERT INTO listings(id,bucket_id,member_id,type,price,seller_zip,condition,review_status)
      VALUES(14,'fixture','seller','sale',60,'30301','Good','approved'),
      (15,'fixture','seller','sale',60,'30301','Good','approved')`);
    await client.query(`INSERT INTO marketplace_offers
      (listing_id,bundle_listing_ids,bundle_listing_snapshots,buyer_id,seller_id,amount_cents,listing_price,proposer_id,status)
      VALUES(14,ARRAY[14,15],'{"14":{"priceCents":6000,"reviewVersion":1},"15":{"priceCents":6000,"reviewVersion":1}}',
      'buyer','seller',9501,'120.00','seller','accepted')`);
    const offeredBundle=await checkoutSelection(client,14,"buyer",[14,15]);
    const offeredBundleProfile=await market.shippingProfile(offeredBundle.listing.member_id);
    const offeredBundleQuote=await calculateShipping(applySellerParcel(offeredBundle.listing,offeredBundle.rows,offeredBundleProfile.parcel),"buyer","90210","US",{apiKey:""});
    await market.checkout(14,"buyer","https://example.invalid",{
      quoteToken:offeredBundleQuote.quoteToken,address,listingIds:[14,15],
    });
    const offeredBundleOrder=(await client.query("SELECT * FROM marketplace_orders WHERE listing_id=14")).rows[0];
    assert.equal(offeredBundleOrder.item_cents,9501);
    assert.equal(sessions.get(offeredBundleOrder.checkout_session_id)!.amount_total,9501+offeredBundleQuote.shippingCents);
    assert.equal(offeredBundleOrder.bundle_items.reduce((sum:number,item:{amountCents:number})=>sum+item.amountCents,0),9501);
    assert.equal((await client.query("SELECT 1 FROM listings WHERE id IN(14,15) AND price=60")).rowCount,2);

    // Auto-release includes existing delivered orders after 24 hours, while
    // any buyer-reported delivery issue keeps an order out of the batch.
    const offerSession=sessions.get(offerOrder.checkout_session_id)!;
    offerSession.status="complete";offerSession.payment_status="paid";
    await market.act(offerOrder.id,"buyer",false,"verify");
    await client.query("UPDATE marketplace_orders SET state='delivered',delivered_at=now()-interval '25 hours' WHERE id=$1",[offerOrder.id]);
    const offeredBundleSession=sessions.get(offeredBundleOrder.checkout_session_id)!;
    offeredBundleSession.status="complete";offeredBundleSession.payment_status="paid";
    await market.act(offeredBundleOrder.id,"buyer",false,"verify");
    await client.query("UPDATE marketplace_orders SET state='delivered',delivered_at=now()-interval '25 hours' WHERE id=$1",[offeredBundleOrder.id]);
    await client.query(`INSERT INTO order_delivery_issues(order_id,category,details,reported_at,reported_by)
      VALUES($1,'damage','Fixture issue',now(),'buyer')`,[offeredBundleOrder.id]);
    const automatic=await market.runAutomaticDeliveryReleases();
    assert.deepEqual(automatic,{eligible:1,released:1,feedbackAdded:1,failed:0,
      printify:{retried:0,released:0,synced:0,paymentRequired:0,failed:0}});
    assert.equal((await market.order(offerOrder.id)).state,"released");
    assert.equal((await market.order(offeredBundleOrder.id)).state,"delivered","orders with a buyer-reported issue are not auto-released");
    const automaticReview=(await client.query("SELECT buyer_id,seller_id,rating,comment,is_automatic FROM seller_reviews WHERE order_id=$1",[offerOrder.id])).rows[0];
    assert.deepEqual(automaticReview,{buyer_id:"buyer",seller_id:"seller",rating:5,comment:"",is_automatic:true});
    assert.equal((await client.query("SELECT 1 FROM seller_reviews WHERE order_id=$1",[offeredBundleOrder.id])).rowCount,0,
      "orders with a buyer-reported issue do not receive automatic ratings");

    const { rows: [after] } = await client.query("SELECT count(*)::int AS profiles FROM public.collector_profiles");
    assert.equal(after.profiles, before.profiles, "no real profiles/founding spots changed");
  } finally {
    await client.query("ROLLBACK");
    if (originalAdminEmail === undefined) delete process.env.POPCORN_ADMIN_EMAIL;
    else process.env.POPCORN_ADMIN_EMAIL = originalAdminEmail;
    for (const table of [...tables, ...printifyTables].reverse()) await client.query(`DROP TABLE IF EXISTS pg_temp.${table}`);
    await client.query("RESET search_path");
    client.release();
  }
});
