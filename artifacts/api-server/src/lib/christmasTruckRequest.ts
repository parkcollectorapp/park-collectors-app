import { pool, type PoolClient } from "@workspace/db";
import { CHRISTMAS_TRUCK_REQUEST as offer } from "@workspace/api-zod/marketplace-policy";

export async function seedChristmasTruckRequest(sql: Pick<PoolClient, "query">) {
  // Only the owner-approved offer is seeded. No announcements, orders, payments
  // or historical member records are created; subsequent owner edits win.
  const result = await sql.query(`INSERT INTO release_request_offers
    (id,category,item_id,title,item_cents,shipping_cents,active,version)
    VALUES($1,'bucket',$2,$3,$4,0,true,$5)
    ON CONFLICT(category,item_id) DO NOTHING RETURNING id`,
  [offer.offerId, offer.itemId, offer.title, offer.itemCents, offer.version]);
  return { created: !!result.rows.length };
}

export async function initializeChristmasTruckRequest() {
  return seedChristmasTruckRequest(pool);
}
