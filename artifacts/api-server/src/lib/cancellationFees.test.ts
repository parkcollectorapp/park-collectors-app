import assert from "node:assert/strict";
import { after, test } from "node:test";
import { randomUUID } from "node:crypto";
import type Stripe from "stripe";
import { pool } from "@workspace/db";
import { Marketplace } from "./marketplace";
import { cancellationBalance } from "./cancellationFees";
import { cancellationFeeCents, SHIPPING_DEADLINE_POLICY } from "@workspace/api-zod/marketplace-policy";
import { processShippingDeadlines } from "./shippingDeadlineWorker";

after(() => pool.end());
test("cancellation fees use the original gross, fixed $5, 2.99%, and 30 cents", () => {
  assert.equal(cancellationFeeCents(6000), 709);
  assert.equal(cancellationFeeCents(7500), 754);
  assert.equal(cancellationFeeCents(10000), 829);
  assert.throws(() => cancellationFeeCents(-1));
  assert.throws(() => cancellationFeeCents(1.1));
});

test("isolated shipping deadline refunds, carry-forward, concurrent payouts, and uncertain transfer recovery", async () => {
  const one = await pool.connect(), two = await pool.connect();
  const schema = `cancellation_test_${randomUUID().replaceAll("-", "")}`;
  const before = (await one.query(`SELECT (SELECT count(*) FROM public.collector_profiles)::int profiles,
    (SELECT count(*) FROM public.marketplace_orders)::int orders,
    (SELECT count(*) FROM public.cancellation_fee_allocations)::int allocations`)).rows[0];
  const charges = new Map<string, any>(), refunds = new Map<string, any[]>();
  const transfers: any[] = [];
  let refundCalls = 0, transferCalls = 0;
  let pendingRefund = false, failRefund = false, uncertainTransfer = false;
  let enteredTransfer: (() => void) | undefined, holdTransfer: Promise<void> | undefined;
  const stripe = {
    charges: { retrieve: async (id: string) => charges.get(id) },
    refunds: {
      list: async ({ charge }: { charge: string }) => ({ data: refunds.get(charge) ?? [] }),
      create: async (p: any) => {
        if (failRefund) throw new Error("Isolated provider failure");
        refundCalls++;
        const refund = { ...p, id: `re_${p.charge}`, status: pendingRefund ? "pending" : "succeeded" };
        refunds.set(p.charge, [refund]);
        if (!pendingRefund) Object.assign(charges.get(p.charge), { refunded: true, amount_refunded: p.amount });
        return refund;
      },
    },
    accounts: { retrieve: async () => ({ payouts_enabled: true, capabilities: { transfers: "active" } }) },
    transfers: {
      retrieve: async (id: string) => transfers.find(t => t.id === id),
      createReversal: async (id: string) => {
        transfers.find(t => t.id === id).reversed = true;
        return { id: `reversal_${id}` };
      },
      list: async ({ transfer_group }: { transfer_group: string }) => ({ data: transfers.filter(t => t.transfer_group === transfer_group) }),
      create: async (p: any) => {
        transferCalls++;
        const transfer = { ...p, id: `tr_${transferCalls}`, reversed: false };
        transfers.push(transfer);
        enteredTransfer?.(); enteredTransfer = undefined;
        if (holdTransfer) await holdTransfer;
        if (uncertainTransfer) { uncertainTransfer = false; throw new Error("Simulated response lost AFTER transfer"); }
        return transfer;
      },
    },
  } as unknown as Stripe;
  const a = new Marketplace(one, stripe), b = new Marketplace(two, stripe);
  const insert = async (id: string, extra: Record<string, unknown> = {}) => {
    const data = {
      id, buyer_id: "buyer", seller_id: "seller", seller_account_id: "acct_fixture",
      bucket_id: "fixture", bucket_name: "Isolated test item", state: "paid",
      item_cents: 9000, shipping_cents: 1000, gross_cents: 10000, fee_cents: 829, net_cents: 9171,
      charge_id: `ch_${id}`, paid_at: new Date(), fulfillment_policy: SHIPPING_DEADLINE_POLICY.version,
      ship_by: new Date(Date.now() - 10000), ...extra,
    };
    const keys = Object.keys(data);
    await one.query(`INSERT INTO marketplace_orders(${keys.join(",")}) VALUES(${keys.map((_,i) => `$${i+1}`).join(",")})`, Object.values(data));
    charges.set(data.charge_id, { id: data.charge_id, paid: true, refunded: false, disputed: false,
      amount: data.gross_cents, amount_refunded: 0 });
  };
  try {
    // Separate schema enables two actual DB sessions to exercise advisory locks,
    // with no real profiles/orders/payments touched.
    await one.query(`CREATE SCHEMA "${schema}"`);
    for (const table of ["collector_profiles", "buckets", "marketplace_orders", "cancellation_fee_allocations", "marketplace_email_deliveries"])
      await one.query(`CREATE TABLE "${schema}".${table} (LIKE public.${table} INCLUDING DEFAULTS INCLUDING CONSTRAINTS INCLUDING INDEXES)`);
    for (const c of [one, two]) await c.query(`SET search_path TO "${schema}",public`);
    await one.query(`INSERT INTO collector_profiles(id,name,email,phone,group_confirmed) VALUES
      ('buyer','Fixture Buyer','buyer@example.invalid','fixture',true),
      ('seller','Fixture Seller','seller@example.invalid','fixture',true)`);
    await one.query("INSERT INTO buckets(id,name,year,destination,park) VALUES('fixture','Fixture',2026,'Fixture','Fixture')");
    await insert("early", { ship_by: new Date(Date.now() + 120 * 3600000) });
    await insert("legacy", { fulfillment_policy: null });
    await insert("shipped", { state: "shipped", shipped_at: new Date() });
    await insert("expired", { label_state: "purchased" });
    for (const id of ["early","legacy","shipped"]) assert.equal(await a.cancelExpiredOrder(id), false);
    await assert.rejects(a.act("expired", "seller", false, "ship", "USPS", "tracking"), /deadline/);
    await a.cancelExpiredOrder("expired");
    const expired = await a.order("expired");
    assert.equal(expired.state, "refunded");
    assert.equal((expired as any).cancellation_fee_cents, 829);
    assert.equal(expired.label_state, "purchased", "label creation is not shipment");
    assert.equal(refunds.get("ch_expired")![0].amount, 10000, "buyer refunded in FULL");
    assert.equal(refundCalls, 1);
    assert.equal(await a.cancelExpiredOrder("expired"), false);
    assert.equal(refundCalls, 1, "duplicate worker execution never refunds twice");
    const emails = (await one.query("SELECT recipient_role,message FROM marketplace_email_deliveries WHERE event='canceled'")).rows;
    assert.equal(emails.length, 2);
    assert.doesNotMatch(emails.find(r => r.recipient_role === "buyer").message.text, /Seller cancellation fee/);
    assert.match(emails.find(r => r.recipient_role === "seller").message.text, /\$8\.29/);
    assert.equal((await cancellationBalance(one,"seller")).outstandingCents, 829);
    assert.equal((await cancellationBalance(one,"buyer")).outstandingCents, 0);

    // Entire small payout offsets debt, remainder carries forward.
    await insert("small", { state: "delivered", shipped_at: new Date(), delivered_at: new Date(), net_cents: 300 });
    await a.act("small","owner",true,"release");
    assert.equal((await a.order("small")).state, "released");
    assert.equal((await a.order("small")).payout_net_cents, 0);
    assert.equal(transferCalls, 0, "zero-dollar Stripe transfer must never be created");
    assert.equal((await cancellationBalance(one,"seller")).outstandingCents, 529);

    // Same seller concurrent payout requests serialize: no double collection.
    await insert("payoutA", { state: "delivered", shipped_at: new Date(), delivered_at: new Date(), net_cents: 1000 });
    await insert("payoutB", { state: "delivered", shipped_at: new Date(), delivered_at: new Date(), net_cents: 1000 });
    let unblock!: () => void, entered!: () => void;
    holdTransfer = new Promise<void>(resolve => { unblock = resolve; });
    const enteredPromise = new Promise<void>(resolve => { entered = resolve; });
    enteredTransfer = entered;
    const pa = a.act("payoutA","owner",true,"release");
    await enteredPromise;
    const pb = b.act("payoutB","owner",true,"release");
    unblock(); holdTransfer = undefined;
    await Promise.all([pa,pb]);
    assert.equal(transfers.reduce((n,t) => n+t.amount,0), 1471);
    assert.equal((await cancellationBalance(one,"seller")).outstandingCents, 0);
    assert.equal((await a.order("payoutA") as any).payout_deduction_cents, 529);
    assert.equal((await a.order("payoutB") as any).payout_deduction_cents, 0);

    // Lost Stripe response keeps the original amount reserved, then recovers.
    await insert("retryDebt");
    await a.cancelExpiredOrder("retryDebt");
    await insert("retryPayout", { state: "delivered", shipped_at: new Date(), delivered_at: new Date(), net_cents: 2000 });
    uncertainTransfer = true;
    await assert.rejects(a.act("retryPayout","owner",true,"release"), /response lost/);
    assert.equal((await cancellationBalance(one,"seller")).reservedCents, 829);
    await assert.rejects(a.act("retryPayout","owner",true,"refund"), /started seller payout/);
    const calls = transferCalls;
    await a.act("retryPayout","owner",true,"release");
    assert.equal(transferCalls,calls);
    assert.equal((await cancellationBalance(one,"seller")).outstandingCents,0);
    assert.equal((await cancellationBalance(one,"seller")).reservedCents,0);

    // Pending/failed refunds never assess fees or claim success.
    await insert("pending");
    pendingRefund = true;
    await a.cancelExpiredOrder("pending");
    assert.equal((await a.order("pending")).state,"refund_pending");
    assert.equal((await a.order("pending") as any).cancellation_fee_cents,0);
    Object.assign(charges.get("ch_pending"), { refunded: true, amount_refunded: 10000 });
    await a.processEvent({ type: "charge.refunded", data: { object: { id: "ch_pending" } } } as Stripe.Event);
    assert.equal((await a.order("pending")).state,"refund_pending", "pending Stripe refund is not a successful refund");
    assert.equal((await a.order("pending") as any).cancellation_fee_cents,0);
    pendingRefund = false;
    refunds.get("ch_pending")![0].status = "succeeded";
    Object.assign(charges.get("ch_pending"), { refunded: true, amount_refunded: 10000 });
    await a.cancelExpiredOrder("pending");
    assert.equal((await a.order("pending") as any).cancellation_fee_cents,829);
    await insert("providerFailure");
    failRefund = true;
    await processShippingDeadlines({ sql: one, ready: () => true, cancel: id => a.cancelExpiredOrder(id) });
    assert.equal((await a.order("providerFailure") as any).cancellation_fee_cents,0);
    assert.ok((await one.query("SELECT deadline_error,deadline_retry_at FROM marketplace_orders WHERE id='providerFailure'")).rows[0].deadline_retry_at);
    failRefund = false;
    await one.query("UPDATE marketplace_orders SET deadline_retry_at=NULL WHERE id='providerFailure'");
    await processShippingDeadlines({ sql: one, ready: () => true, cancel: id => a.cancelExpiredOrder(id) });
    assert.equal((await a.order("providerFailure")).state,"refunded");
    assert.equal((await a.order("early")).state,"paid");
    assert.equal((await a.order("legacy")).state,"paid");
    assert.equal((await a.order("shipped")).state,"shipped");
    // A later full Dashboard refund reverses its seller transfer and voids,
    // rather than erasing, that payout's old-debt recovery.
    const outstandingBeforeReturn = (await cancellationBalance(one,"seller")).outstandingCents;
    Object.assign(charges.get("ch_payoutA"), { refunded: true, amount_refunded: 10000 });
    refunds.set("ch_payoutA", [{ id: "re_return", status: "succeeded", amount: 10000, metadata: {} }]);
    const event = { type: "charge.refunded", data: { object: { id: "ch_payoutA" } } } as Stripe.Event;
    await a.processEvent(event);
    await a.processEvent(event);
    assert.equal((await a.order("payoutA")).state,"refunded");
    assert.equal((await cancellationBalance(one,"seller")).outstandingCents,outstandingBeforeReturn + 529);
    assert.equal((await one.query("SELECT voided_at FROM cancellation_fee_allocations WHERE payout_order_id='payoutA'")).rows[0].voided_at instanceof Date,true);
    assert.equal(transfers.find(t => t.transfer_group === "payoutA").reversed,true);
  } finally {
    for (const c of [one,two]) await c.query("RESET search_path");
    await one.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    const afterCounts = (await one.query(`SELECT (SELECT count(*) FROM public.collector_profiles)::int profiles,
      (SELECT count(*) FROM public.marketplace_orders)::int orders,
      (SELECT count(*) FROM public.cancellation_fee_allocations)::int allocations`)).rows[0];
    assert.deepEqual(afterCounts, before, "real data is unchanged");
    one.release(); two.release();
  }
});
