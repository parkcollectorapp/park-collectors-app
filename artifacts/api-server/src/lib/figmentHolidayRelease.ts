import { pool, type PoolClient } from "@workspace/db";
import { FIGMENT_HOLIDAY_PREORDER as preorder } from "@workspace/api-zod/marketplace-policy";

/** Explicit owner-approved announcement, not a general catalog-import side effect.
 * Offer insertion is the once-only campaign marker. Owner edits are never reset.
 * Transaction + unique item key make concurrent replica starts safe. */
export async function seedFigmentHolidayRelease(
  sql: Pick<PoolClient, "query">,
  announce: boolean,
) {
  await sql.query("BEGIN");
  try {
    const {rows} = await sql.query(`INSERT INTO release_request_offers
      (id,category,item_id,title,item_cents,shipping_cents,active,version)
      VALUES($1,'bucket',$2,$3,$4,0,true,$5)
      ON CONFLICT(category,item_id) DO NOTHING RETURNING id`,
    [preorder.offerId,preorder.itemId,preorder.title,preorder.itemCents,preorder.version]);
    // Apply the owner's explicit $55 -> $65 correction only to the original
    // offer version. Existing checkout rows keep their immutable $55 snapshots,
    // and any later owner-edited price/version remains untouched.
    const {rows:corrected} = await sql.query(`UPDATE release_request_offers
      SET item_cents=$2,version=$3,stripe_price_id=NULL,updated_at=now()
      WHERE category='bucket' AND item_id=$1 AND item_cents=5500
        AND version='8e613aed-6681-49a4-afb7-22460b6a7369'
      RETURNING id`,[preorder.itemId,preorder.itemCents,preorder.version]);
    if (rows.length && announce) {
      await sql.query(`INSERT INTO release_alert_deliveries
        (member_id,bucket_id,new_design_confirmed_at,new_design_confirmed_by,confirmed_design_release_ids)
        SELECT id,$1,now(),'owner-approved-figment-holiday-announcement',ARRAY[$1]::text[]
        FROM collector_profiles WHERE group_confirmed=true AND release_emails=true AND trim(email)<>''
        ON CONFLICT(member_id,bucket_id) DO NOTHING`,[preorder.itemId]);
      // Release email queue is the sole email sender. Inbox events do not send
      // a second email, and are delivered even to email-opted-out members.
      await sql.query(`INSERT INTO member_notification_events(id,member_id,kind,source_id,email_status)
        SELECT 'bucket-release:'||$1||':'||id,id,'release_announcement',$1,'skipped'
        FROM collector_profiles WHERE group_confirmed=true ON CONFLICT(id) DO NOTHING`,[preorder.itemId]);
    }
    await sql.query("COMMIT");
    return {created:!!rows.length,corrected:!!corrected.length,announced:!!rows.length&&announce};
  } catch(error) {
    await sql.query("ROLLBACK");
    throw error;
  }
}

export async function initializeFigmentHolidayRelease() {
  const sql=await pool.connect();
  try {
    // Never contact real members from a development restart or test run.
    return await seedFigmentHolidayRelease(sql,process.env.REPLIT_DEPLOYMENT==="1");
  } finally {sql.release();}
}
