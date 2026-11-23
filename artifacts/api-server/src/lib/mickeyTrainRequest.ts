import { pool, type PoolClient } from "@workspace/db";
import { MICKEY_TRAIN_REQUEST as offer } from "@workspace/api-zod/marketplace-policy";

export async function seedMickeyTrainRequest(sql: Pick<PoolClient, "query">) {
  // Move only known app-managed prices to the owner-approved $75 price.
  // Preserve later owner edits, pauses, and already-created order snapshots.
  const result = await sql.query(`INSERT INTO release_request_offers
    (id,category,item_id,title,item_cents,shipping_cents,active,version)
    VALUES($1,'bucket',$2,$3,$4,0,true,$5)
    ON CONFLICT(category,item_id) DO UPDATE
      SET title=EXCLUDED.title,item_cents=EXCLUDED.item_cents,version=EXCLUDED.version,updated_at=now()
      WHERE release_request_offers.version=ANY($6::text[])
    RETURNING id,(xmax=0) AS inserted`,
  [offer.offerId, offer.itemId, offer.title, offer.itemCents, offer.version,
    ["1b07d6b5-1226-47a4-aa6f-eaa955490367", "c94e7b3e-09f8-44dc-a2c3-c5334a6b0367"]]);
  const row=result.rows[0];
  return { created: !!row?.inserted, updated: !!row && !row.inserted };
}

export async function initializeMickeyTrainRequest() {
  return seedMickeyTrainRequest(pool);
}
