import { pool } from "@workspace/db";
import { logger } from "./logger";
import { isAdminEmail } from "./collectorAccess";
import { Marketplace } from "./marketplace";
import { getStripeClient, stripeReady } from "../stripeClient";

const corrections = [
  { bucketId: "368", previousPrice: "45.00", price: "70.00" },
  { bucketId: "367", previousPrice: "50.00", price: "75.00" },
] as const;

export function correctedOwnerListingPrice(bucketId: string, currentPrice: string) {
  const correction = corrections.find(item => item.bucketId === bucketId && item.previousPrice === currentPrice);
  return correction?.price ?? null;
}

/**
 * Apply the owner's explicitly requested prices to only their own matching
 * approved listings. Any unpaid Checkout using the old price is expired first.
 */
export async function applyOwnerListingPriceCorrections() {
  const sql = await pool.connect();
  try {
    const { rows } = await sql.query(`SELECT l.id,l.member_id,l.bucket_id,l.price::text AS price,p.email
      FROM listings l JOIN collector_profiles p ON p.id=l.member_id
      WHERE l.bucket_id=ANY($1::text[]) AND l.status IN ('listed','reserved')
        AND l.review_status='approved'`, [corrections.map(item => item.bucketId)]);
    const targets = rows.filter(row =>
      isAdminEmail(String(row.email ?? "")) &&
      correctedOwnerListingPrice(String(row.bucket_id), String(row.price)) !== null);
    if (!targets.length) return { updated: 0, expiredCheckouts: 0 };

    const listingIds = targets.map(row => Number(row.id));
    const { rows: pendingOrders } = await sql.query(`SELECT DISTINCT o.id
      FROM marketplace_orders o
      WHERE o.state='listed' AND (
        o.listing_id=ANY($1::int[]) OR EXISTS (
          SELECT 1 FROM jsonb_array_elements(coalesce(o.bundle_items,'[]'::jsonb)) item
          WHERE (item->>'listingId')::int=ANY($1::int[])
        )
      )`, [listingIds]);
    if (pendingOrders.length && !stripeReady())
      throw new Error("Stripe is unavailable, so old-price checkouts cannot be expired safely.");

    let expiredCheckouts = 0;
    if (pendingOrders.length) {
      const marketplace = new Marketplace(sql, getStripeClient());
      for (const order of pendingOrders) {
        await marketplace.expirePendingCheckoutForListingPriceChange(String(order.id));
        expiredCheckouts++;
      }
    }

    let updated = 0;
    await sql.query("BEGIN");
    try {
      for (const row of targets) {
        const newPrice = correctedOwnerListingPrice(String(row.bucket_id), String(row.price));
        if (!newPrice) continue;
        const result = await sql.query(`UPDATE listings
          SET price=$4,inventory_version=inventory_version+1,review_version=review_version+1
          WHERE id=$1 AND member_id=$2 AND bucket_id=$3 AND price=$5
            AND status='listed' AND review_status='approved'
          RETURNING id`,
        [row.id, row.member_id, row.bucket_id, newPrice, row.price]);
        updated += result.rowCount ?? 0;
      }
      await sql.query("COMMIT");
    } catch (error) {
      await sql.query("ROLLBACK");
      throw error;
    }
    return { updated, expiredCheckouts };
  } finally {
    sql.release();
  }
}

export async function initializeOwnerListingPriceCorrections() {
  try {
    const result = await applyOwnerListingPriceCorrections();
    logger.info(result, "Owner-approved marketplace listing price corrections checked");
    return result;
  } catch (error) {
    logger.error({ err: error }, "Owner marketplace price correction needs review");
    return { updated: 0, expiredCheckouts: 0, error: true };
  }
}
