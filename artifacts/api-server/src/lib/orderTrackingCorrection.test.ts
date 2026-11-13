import assert from "node:assert/strict";
import { after, test } from "node:test";
import { pool } from "@workspace/db";
import { correctOrderTracking } from "./orderTrackingCorrection";

after(async () => { await pool.end(); });

test("tracking correction refuses non-owners and invalid input before accessing orders", async () => {
  const sql = { query: async () => { throw new Error("must not query"); } } as unknown as Parameters<typeof correctOrderTracking>[0];
  await assert.rejects(correctOrderTracking(sql, "order", false, { carrier: "USPS", trackingNumber: "9334611043900247982124" }), /Owner access/);
  for (const input of [
    { carrier: "Unknown", trackingNumber: "123456" },
    { carrier: "USPS", trackingNumber: "     " },
    { carrier: "USPS", trackingNumber: "<invalid>" },
    { carrier: "USPS", trackingNumber: "1".repeat(51) },
  ]) await assert.rejects(correctOrderTracking(sql, "order", true, input), /valid tracking number/);
});

test("tracking correction strips all spaces and preserves shipment, delivery, payment and label fields", async () => {
  const sql = await pool.connect();
  await sql.query("BEGIN");
  try {
    // Session-local fixture only: no real orders or Stripe requests.
    await sql.query(`CREATE TEMP TABLE marketplace_orders(
      id text PRIMARY KEY,state text,carrier text,tracking_number text,tracking_checked_at timestamptz,
      paid_at timestamptz,charge_id text,label_state text,shipped_at timestamptz,
      delivered_at timestamptz,released_at timestamptz,transfer_id text,label_shipment_id text,postage_cents integer
    ) ON COMMIT DROP`);
    for (const state of ["paid", "shipped", "delivered", "released", "refunded"]) {
      await sql.query(`INSERT INTO marketplace_orders VALUES(
        $1,$1,'USPS','wrong','2026-11-01','2026-10-28','ch_fixture','purchased',
        '2026-11-02','2026-11-03','2026-11-04','tr_fixture','shp_fixture',950)`, [state]);
    }
    for (const state of ["paid", "shipped", "delivered", "released"]) {
      const { rows: [before] } = await sql.query("SELECT * FROM marketplace_orders WHERE id=$1", [state]);
      await correctOrderTracking(sql, state, true, { carrier: "USPS", trackingNumber: " 9334 6110\t4390 0247 9821 24 " });
      const { rows: [updated] } = await sql.query("SELECT * FROM marketplace_orders WHERE id=$1", [state]);
      assert.deepEqual(updated, { ...before, tracking_number: "9334611043900247982124", tracking_checked_at: null });
    }
    await assert.rejects(correctOrderTracking(sql, "refunded", true, { carrier: "UPS", trackingNumber: "1z 123456" }), /paid order/);
    for (const labelState of ["buying", "review"]) {
      await sql.query("UPDATE marketplace_orders SET label_state=$1 WHERE id='paid'", [labelState]);
      await assert.rejects(correctOrderTracking(sql, "paid", true, { carrier: "UPS", trackingNumber: "1z123456" }), /uncertain label/);
    }
    await sql.query("UPDATE marketplace_orders SET label_state=NULL,paid_at=NULL WHERE id='paid'");
    await assert.rejects(correctOrderTracking(sql, "paid", true, { carrier: "USPS", trackingNumber: "123456" }), /paid order/);
    await assert.rejects(correctOrderTracking(sql, "missing", true, { carrier: "USPS", trackingNumber: "123456" }), /paid order/);
  } finally {
    await sql.query("ROLLBACK");
    sql.release();
  }
});
