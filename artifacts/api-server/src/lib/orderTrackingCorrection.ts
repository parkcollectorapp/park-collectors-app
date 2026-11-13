import type { PoolClient } from "@workspace/db";
import { MarketplaceError } from "./marketplacePolicy";

/** Correction only: no shipment timestamp, money, label or receipt side effects. */
export async function correctOrderTracking(
  sql: Pick<PoolClient, "query">, id: string, admin: boolean,
  input: { carrier: string; trackingNumber: string },
) {
  if (!admin) throw new MarketplaceError("Owner access is required to edit tracking.", 403);
  const tracking = input.trackingNumber.replace(/\s/g, "").toUpperCase();
  if (!["USPS", "UPS", "FedEx"].includes(input.carrier) || !/^[A-Z0-9]{5,50}$/.test(tracking))
    throw new MarketplaceError("Choose USPS, UPS or FedEx and enter a valid tracking number.", 400);
  const { rows } = await sql.query(
    `UPDATE marketplace_orders SET carrier=$2,tracking_number=$3,tracking_checked_at=NULL
     WHERE id=$1 AND state IN('paid','shipped','delivered','released')
       AND paid_at IS NOT NULL AND charge_id IS NOT NULL
       AND coalesce(label_state,'') NOT IN('buying','review')
     RETURNING id`,
    [id, input.carrier, tracking],
  );
  if (!rows.length)
    throw new MarketplaceError("Tracking can only be corrected on a paid order with no uncertain label purchase.", 409);
}
