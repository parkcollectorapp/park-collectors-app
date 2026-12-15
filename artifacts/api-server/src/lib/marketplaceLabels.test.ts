import assert from "node:assert/strict";
import { after, test } from "node:test";
import type Stripe from "stripe";
import { pool } from "@workspace/db";
import { Marketplace } from "./marketplace";
import { EasyPostLabelError, EasyPostLabels, type EasyPostShipment, type LabelProvider } from "./easyPostLabels";

after(async () => { await pool.end(); });
const from = { name: "Fixture Seller", line1: "Test address", city: "Atlanta", state: "GA", postalCode: "30301", country: "US" };
const to = { name: "Fixture Buyer", address: { line1: "Test address", city: "Beverly Hills", state: "CA", postal_code: "90210", country: "US" } };
const parcel = { weightOz: 64, length: 14, width: 12, height: 12 };

test("isolated paid order: quote, label purchase, print link, automatic tracking, shipment, delivery and postage-adjusted payout", async () => {
  const client = await pool.connect();
  const tables = ["collector_profiles", "buckets", "listings", "seller_payout_accounts", "seller_shipping_profiles", "marketplace_orders", "cancellation_fee_allocations", "bucket_states", "catalog_design_members", "marketplace_email_deliveries", "member_notification_events"];
  const shipments = new Map<string, EasyPostShipment>();
  let creates = 0, buys = 0, transfers = 0;
  let mode = "test", buyFailure = "", live = false, chargePaid = true;
  const provider: LabelProvider = {
    create: async (orderId, sender, receiver, box) => {
      assert.equal(sender.postalCode, orderId === "reassigned" ? "30117" : "30301");
      assert.equal(receiver.postalCode, "90210");
      assert.deepEqual(box, parcel);
      const result: EasyPostShipment = { id: `shp_fixture_${++creates}`, reference: orderId, mode,
        rates: [{ id: `rate_${creates}`, carrier: "USPS", service: "GroundAdvantage", rate: "12.00", currency: "USD", delivery_days: 4 }] };
      shipments.set(result.id, result); return result;
    },
    retrieve: async id => { const value = shipments.get(id); assert.ok(value); return value; },
    buy: async (id, rateId) => {
      buys++;
      if (buyFailure === "definitive") throw new EasyPostLabelError("EasyPost rejected the label request (HTTP 402). Check your EasyPost billing balance.", true);
      const shipment = shipments.get(id)!;
      shipment.selected_rate = shipment.rates!.find(rate => rate.id === rateId);
      shipment.postage_label = { label_pdf_url: "https://example.invalid/fixture.pdf" };
      shipment.tracking_code = "FIXTURE-TRACKING";
      if (buyFailure === "timeout") throw new EasyPostLabelError("Simulated timeout");
      return shipment;
    },
  };
  const stripe = {
    charges: { retrieve: async () => ({ paid: chargePaid, refunded: false, disputed: false, amount_refunded: 0, amount: 7500, livemode: live }) },
    accounts: { retrieve: async () => ({ payouts_enabled: true, capabilities: { transfers: "active" } }) },
    transfers: {
      list: async () => ({ data: [] }),
      create: async (params: { amount: number }) => {
        transfers++;
        assert.equal(params.amount, 5546);
        return { ...params, id: "tr_fixture", reversed: false, currency: "usd" };
      },
    },
  } as unknown as Stripe;
  try {
    for (const table of tables) await client.query(`CREATE TEMP TABLE ${table} (LIKE public.${table} INCLUDING DEFAULTS INCLUDING CONSTRAINTS INCLUDING INDEXES)`);
    await client.query("SET search_path TO pg_temp,public");
    await client.query(`INSERT INTO collector_profiles (id,name,email,phone,group_confirmed)
      VALUES ('buyer','Buyer','buyer@example.invalid','fixture',true),('seller','Seller','seller@example.invalid','fixture',true),
        ('mitch','Mitch','mitch@example.invalid','fixture',true)`);
    await client.query("INSERT INTO buckets (id,name,year,destination,park) VALUES ('fixture','Fixture',2026,'Fixture','Fixture')");
    await client.query("INSERT INTO listings (id,bucket_id,member_id,type,price,shipping_price,seller_zip,condition) VALUES (1,'fixture','seller','sale',60,15,'30301','Fixture')");
    await client.query(`INSERT INTO seller_shipping_profiles(member_id,return_address,parcel) VALUES
      ('seller',$1::jsonb,$2::jsonb),('mitch',$3::jsonb,$2::jsonb)`, [
      JSON.stringify(from), JSON.stringify(parcel),
      JSON.stringify({ ...from, postalCode: "30117" }),
    ]);
    const seed = async (id: string, seller = "seller") => {
      await client.query(`INSERT INTO marketplace_orders
        (id,listing_id,buyer_id,seller_id,bucket_id,bucket_name,seller_account_id,state,item_cents,shipping_cents,
        gross_cents,fee_cents,platform_fee_cents,processing_fee_cents,net_cents,charge_id,shipping_details,shipping_quote,paid_at)
        VALUES ($1,1,'buyer',$5,'fixture','Fixture','acct_fixture','paid',6000,1500,7500,754,500,254,6746,$2,$3,$4,now())`,
      [id, `ch_${id}`, JSON.stringify(to), JSON.stringify({ parcel, postalCode: "90210" }), seller]);
    };
    const market = new Marketplace(client, stripe, provider);
    await seed("normal");
    await assert.rejects(market.quoteLabel("normal", "buyer", false, { fromAddress: from }), /Only the seller/);
    await assert.rejects(market.quoteLabel("normal", "outsider", false, { fromAddress: from }), /Only the seller/);
    await assert.rejects(market.quoteLabel("normal", "seller", false, { fromAddress: { ...from, postalCode: "10001" } }), /return ZIP/);
    await assert.rejects(market.quoteLabel("normal", "seller", false, { fromAddress: from, parcel: { ...parcel, weightOz: -1 } }), /ounces/);
    chargePaid = false;
    await assert.rejects(market.quoteLabel("normal", "seller", false, { fromAddress: from }), /payment cannot/);
    chargePaid = true;
    assert.equal(creates, 0);
    await seed("reassigned", "mitch");
    const reassignedQuote = await market.quoteLabel("reassigned", "mitch", false,
      { fromAddress: { ...from, postalCode: "30117" } });
    assert.equal(reassignedQuote.rates.length, 1, "a reassigned seller can quote from their own ZIP instead of the original listing ZIP");
    mode = "production";
    await assert.rejects(market.quoteLabel("normal", "seller", false, { fromAddress: from }), /matching live\/test/);
    mode = "test";
    const quote = await market.quoteLabel("normal", "seller", false, { fromAddress: from });
    assert.equal(quote.netBeforePostageCents, 6746);
    assert.equal(quote.testMode, true);
    assert.equal(buys, 0, "quotes never buy postage");
    const input = { shipmentId: quote.shipmentId, rateId: quote.rates[0].id };
    await assert.rejects(market.buyLabel("normal", "seller", false, { ...input, rateId: "other-order-rate" }), /quoted service/);
    await client.query("UPDATE marketplace_orders SET net_cents=100 WHERE id='normal'");
    await assert.rejects(market.buyLabel("normal", "seller", false, input), /remaining payout/);
    await client.query("UPDATE marketplace_orders SET net_cents=6746 WHERE id='normal'");
    await market.buyLabel("normal", "seller", false, input);
    const bought = (await client.query("SELECT * FROM marketplace_orders WHERE id='normal'")).rows[0];
    assert.equal(bought.label_state, "purchased");
    assert.equal(bought.label_url, "https://example.invalid/fixture.pdf");
    assert.equal(bought.postage_cents, 1200);
    assert.equal(bought.net_cents, 5546);
    assert.equal(bought.state, "paid", "label purchase does not falsely claim physical shipment");
    assert.equal(bought.carrier, "USPS");
    assert.equal(bought.tracking_number, "FIXTURE-TRACKING");
    await market.buyLabel("normal", "seller", false, input);
    assert.equal(buys, 1);
    assert.equal((await market.order("normal")).net_cents, 5546, "postage deducted exactly once");
    await market.act("normal", "seller", false, "ship", bought.carrier, bought.tracking_number);
    await market.act("normal", "buyer", false, "receive");
    assert.equal((await market.order("normal")).state, "released");
    assert.equal(transfers, 1);
    assert.equal((await client.query("SELECT owned FROM bucket_states WHERE member_id='buyer' AND bucket_id='fixture'")).rows[0].owned, true);
    assert.equal((await client.query("SELECT * FROM marketplace_email_deliveries WHERE order_id='normal'")).rowCount, 4, "shipping/delivery emails still queued");

    await seed("timeout");
    const retryQuote = await market.quoteLabel("timeout", "owner", true, { fromAddress: from });
    const retryInput = { shipmentId: retryQuote.shipmentId, rateId: retryQuote.rates[0].id };
    buyFailure = "timeout";
    await assert.rejects(market.buyLabel("timeout", "seller", false, retryInput), /outcome is not confirmed/);
    assert.equal((await market.order("timeout")).label_state, "review");
    await assert.rejects(market.quoteLabel("timeout", "seller", false, { fromAddress: from }), /existing label/);
    await assert.rejects(market.act("timeout", "seller", false, "ship", "USPS", "fixture"), /uncertain shipping-label/);
    await assert.rejects(market.act("timeout", "owner", true, "refund"), /uncertain shipping-label/);
    const buysBeforeRecovery = buys;
    await market.buyLabel("timeout", "seller", false, retryInput);
    assert.equal(buys, buysBeforeRecovery, "lost purchase response is recovered by retrieval, never purchased again");
    assert.equal((await market.order("timeout")).net_cents, 5546);

    await seed("unresolved");
    const unresolved = await market.quoteLabel("unresolved", "seller", false, { fromAddress: from });
    await client.query("UPDATE marketplace_orders SET label_state='buying',label_rate_id=$2 WHERE id=$1", ["unresolved", unresolved.rates[0].id]);
    await assert.rejects(market.buyLabel("unresolved", "seller", false, { shipmentId: unresolved.shipmentId, rateId: unresolved.rates[0].id }), /second purchase is blocked/);
    assert.equal(buys, buysBeforeRecovery);

    await seed("declined");
    const declined = await market.quoteLabel("declined", "seller", false, { fromAddress: from });
    buyFailure = "definitive";
    await assert.rejects(market.buyLabel("declined", "seller", false, { shipmentId: declined.shipmentId, rateId: declined.rates[0].id }), /HTTP 402/);
    assert.equal((await market.order("declined")).label_state, "quoted");
    assert.equal((await market.order("declined")).net_cents, 6746);
    assert.equal(transfers, 1, "no early payout on label purchase");
    await seed("zero-net");
    await client.query("UPDATE marketplace_orders SET net_cents=0,state='delivered' WHERE id='zero-net'");
    await market.act("zero-net", "owner", true, "release");
    assert.equal((await market.order("zero-net")).state, "released");
    assert.equal(transfers, 1, "a zero seller balance must not attempt an invalid zero-dollar Stripe transfer");
    assert.equal(live, false);
    await seed("automatic");
    buyFailure = "";
    const autoCreateStart = creates, autoBuyStart = buys;
    await (market as unknown as { autoPurchaseLabel: (id: string) => Promise<void> }).autoPurchaseLabel("automatic");
    const automatic = await market.order("automatic");
    assert.equal(automatic.label_state, "purchased", "a verified paid order automatically buys its cheapest eligible label");
    assert.equal(automatic.postage_cents, 1200);
    assert.equal(automatic.net_cents, 5546, "confirmed postage reduces seller proceeds exactly once");
    assert.equal(creates, autoCreateStart + 1);
    assert.equal(buys, autoBuyStart + 1);
    await (market as unknown as { autoPurchaseLabel: (id: string) => Promise<void> }).autoPurchaseLabel("automatic");
    assert.equal(creates, autoCreateStart + 1, "repeat payment processing never buys a second label");
    await seed("automatic-too-expensive");
    await client.query("UPDATE marketplace_orders SET net_cents=500 WHERE id='automatic-too-expensive'");
    const buyStart = buys, quoteStart = creates;
    await (market as unknown as { autoPurchaseLabel: (id: string) => Promise<void> }).autoPurchaseLabel("automatic-too-expensive");
    const blocked = await market.order("automatic-too-expensive");
    assert.equal(blocked.label_state, "needs_action");
    assert.match(blocked.label_message ?? "", /exceeds.*proceeds/i);
    assert.equal(buys, buyStart, "the system does not buy postage beyond the seller's remaining payout");
    await (market as unknown as { autoPurchaseLabel: (id: string) => Promise<void> }).autoPurchaseLabel("automatic-too-expensive");
    assert.equal(creates, quoteStart + 1, "a blocked automatic label does not create repeated postage quotes");
  } finally {
    await client.query("ROLLBACK");
    for (const table of tables.reverse()) await client.query(`DROP TABLE IF EXISTS pg_temp.${table}`);
    await client.query("RESET search_path");
    client.release();
  }
});
