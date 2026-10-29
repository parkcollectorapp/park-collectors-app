import type { PoolClient } from "@workspace/db";
import { cancellationFeeCents, SHIPPING_DEADLINE_POLICY } from "@workspace/api-zod/marketplace-policy";
import { MarketplaceError } from "./marketplacePolicy";

type Sql = Pick<PoolClient, "query">;

export async function assessCancellationFee(sql: Sql, id: string) {
  const { rows: [o] } = await sql.query(`SELECT * FROM marketplace_orders WHERE id=$1`, [id]);
  if (o?.fulfillment_policy !== SHIPPING_DEADLINE_POLICY.version || !o.cancellation_reason ||
      !o.paid_at || o.shipped_at || o.state !== "refunded") return;
  await sql.query(`UPDATE marketplace_orders SET cancellation_fee_cents=$2 WHERE id=$1 AND cancellation_fee_cents=0`,
    [id, cancellationFeeCents(o.gross_cents)]);
}

export async function cancellationBalance(sql: Sql, sellerId: string) {
  const { rows } = await sql.query(`SELECT o.id,o.bucket_name,o.cancellation_fee_cents,o.refunded_at,
    coalesce(sum(a.amount_cents) FILTER (WHERE a.settled_at IS NOT NULL),0)::int AS recovered,
    coalesce(sum(a.amount_cents) FILTER (WHERE a.settled_at IS NULL),0)::int AS reserved
    FROM marketplace_orders o LEFT JOIN cancellation_fee_allocations a ON a.fee_order_id=o.id AND a.voided_at IS NULL
    WHERE o.seller_id=$1 AND o.cancellation_fee_cents>0
    GROUP BY o.id ORDER BY o.refunded_at DESC,o.id`, [sellerId]);
  return {
    outstandingCents: rows.reduce((n, r) => n + r.cancellation_fee_cents - r.recovered, 0),
    reservedCents: rows.reduce((n, r) => n + r.reserved, 0),
    fees: rows.map(r => ({ orderId: r.id, itemName: r.bucket_name, feeCents: r.cancellation_fee_cents,
      recoveredCents: r.recovered, reservedCents: r.reserved, createdAt: r.refunded_at.toISOString() })),
  };
}

/** Caller holds the order AND seller advisory locks. Reservations and the exact
 * Stripe transfer amount commit together, so retries never change that amount.
 */
export async function reserveCancellationDeductions(sql: Sql, id: string, previousTransferAmount?: number) {
  await sql.query("BEGIN");
  try {
    const { rows: [o] } = await sql.query("SELECT * FROM marketplace_orders WHERE id=$1 FOR UPDATE", [id]);
    if (o.payout_net_cents !== null) { await sql.query("COMMIT"); return o.payout_net_cents as number; }
    if (!Number.isSafeInteger(o.net_cents) || o.net_cents < 0) throw new MarketplaceError("Invalid payout amount.");
    if (previousTransferAmount !== undefined && previousTransferAmount !== o.net_cents)
      throw new MarketplaceError("Existing transfer needs owner review.");
    let remaining = o.net_cents as number;
    if (previousTransferAmount === undefined && remaining > 0) {
      const { rows: fees } = await sql.query(`SELECT id,cancellation_fee_cents FROM marketplace_orders
        WHERE seller_id=$1 AND cancellation_fee_cents>0 AND state='refunded' ORDER BY refunded_at,id FOR UPDATE`, [o.seller_id]);
      for (const fee of fees) {
        const { rows: [used] } = await sql.query("SELECT coalesce(sum(amount_cents),0)::int AS amount FROM cancellation_fee_allocations WHERE fee_order_id=$1 AND voided_at IS NULL", [fee.id]);
        const amount = Math.min(remaining, Math.max(0, fee.cancellation_fee_cents - used.amount));
        if (amount > 0) await sql.query("INSERT INTO cancellation_fee_allocations(fee_order_id,payout_order_id,amount_cents) VALUES($1,$2,$3)", [fee.id, id, amount]);
        remaining -= amount;
        if (remaining === 0) break;
      }
    }
    await sql.query("UPDATE marketplace_orders SET payout_net_cents=$2,payout_deduction_cents=net_cents-$2 WHERE id=$1", [id, remaining]);
    await sql.query("COMMIT");
    return remaining;
  } catch (error) { await sql.query("ROLLBACK"); throw error; }
}

export async function settlePayoutDeductions(sql: Sql, id: string, transferId: string | null) {
  await sql.query("BEGIN");
  try {
    await sql.query("UPDATE cancellation_fee_allocations SET settled_at=coalesce(settled_at,now()) WHERE payout_order_id=$1", [id]);
    await sql.query("UPDATE marketplace_orders SET state='released',transfer_id=$2,released_at=coalesce(released_at,now()) WHERE id=$1", [id, transferId]);
    await sql.query("COMMIT");
  } catch (error) { await sql.query("ROLLBACK"); throw error; }
}
