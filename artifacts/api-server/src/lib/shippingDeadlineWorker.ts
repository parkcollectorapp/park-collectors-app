import { pool, type PoolClient } from "@workspace/db";
import { SHIPPING_DEADLINE_POLICY } from "@workspace/api-zod/marketplace-policy";
import { stripeReady } from "../stripeClient";
import { withMarketplace } from "./marketplace";
import { MarketplaceError } from "./marketplacePolicy";
import { logger } from "./logger";

let started = false, busy = false;
export async function processShippingDeadlines(options: {
  sql?: Pick<PoolClient, "query">; ready?: () => boolean; cancel?: (id: string) => Promise<unknown>;
} = {}) {
  if (!(options.ready ?? stripeReady)()) return;
  const sql = options.sql ?? pool;
  const cancel = options.cancel ?? ((id: string) => withMarketplace(service => service.cancelExpiredOrder(id)));
  const { rows } = await sql.query(`SELECT id FROM marketplace_orders
    WHERE fulfillment_policy=$1 AND paid_at IS NOT NULL AND shipped_at IS NULL AND transfer_id IS NULL
      AND state IN ('paid','refund_pending','refund_failed') AND (ship_by<=now() OR cancellation_reason IS NOT NULL)
      AND (deadline_retry_at IS NULL OR deadline_retry_at<=now())
    ORDER BY coalesce(deadline_retry_at,ship_by),id LIMIT 25`, [SHIPPING_DEADLINE_POLICY.version]);
  for (const { id } of rows) {
    try {
      await cancel(id);
      await sql.query(`UPDATE marketplace_orders SET deadline_retry_at=now()+interval '15 minutes'
        WHERE id=$1 AND state='refund_pending'`, [id]);
    }
    catch (error) {
      const reason = error instanceof MarketplaceError ? error.message : "Refund could not be confirmed; retry or owner review is required.";
      await sql.query("UPDATE marketplace_orders SET deadline_retry_at=now()+interval '15 minutes',deadline_error=$2 WHERE id=$1 AND state IN ('paid','refund_pending','refund_failed')", [id, reason]);
      logger.warn({ orderId: id, reason }, "Shipping-deadline cancellation remains unresolved");
    }
  }
}
export function startShippingDeadlineWorker() {
  if (started) return;
  started = true;
  const run = async () => {
    if (busy) return;
    busy = true;
    try { await processShippingDeadlines(); }
    catch { logger.error("Shipping-deadline queue could not be read; next run will retry."); }
    finally { busy = false; }
  };
  setInterval(() => void run(), 60_000).unref();
  void run();
}
