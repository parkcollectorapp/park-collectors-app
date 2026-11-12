import { pool, type PoolClient } from "@workspace/db";
import { SANTA_MICKEY_SIPPER_REQUEST as offer } from "@workspace/api-zod/marketplace-policy";

export async function seedSantaMickeySipperRequest(sql: Pick<PoolClient, "query">) {
  // Seed the owner-approved item amount once; later owner changes take priority.
  const result = await sql.query(`INSERT INTO release_request_offers
    (id,category,item_id,title,item_cents,shipping_cents,active,version)
    VALUES($1,'sippers',$2,$3,$4,0,true,$5)
    ON CONFLICT(category,item_id) DO NOTHING RETURNING id`,
  [offer.offerId, offer.itemId, offer.title, offer.itemCents, offer.version]);
  return { created: !!result.rows.length };
}

export async function initializeSantaMickeySipperRequest() {
  return seedSantaMickeySipperRequest(pool);
}
