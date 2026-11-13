import { pool, type PoolClient } from "@workspace/db";
import { orderTracking } from "./orderTracking";
import { enqueueMarketplaceEmails } from "./marketplaceEmails";
import { kickMemberNotifications } from "./memberNotifications";
import { logger } from "./logger";

type Progress = {status:string;testMode:boolean};
/** Provider calls may create a tracker. Serialize across app instances as well
 * as in-memory callers so a simultaneous page refresh cannot create duplicates. */
export async function withOrderTrackingLock<T>(sql: Pick<PoolClient,"query">, id:string, work:()=>Promise<T>):Promise<T|null> {
  const {rows:[lock]}=await sql.query("SELECT pg_try_advisory_lock(hashtextextended($1,0)) AS locked",[`order-tracking:${id}`]);
  if(!lock?.locked) return null;
  try{return await work();}
  finally{await sql.query("SELECT pg_advisory_unlock(hashtextextended($1,0))",[`order-tracking:${id}`]);}
}
/** Carrier delivery invites a buyer decision; it never confirms acceptance,
 * changes ownership or calls Stripe. Tests/simulated trackers cannot notify. */
export async function notifyCarrierDelivery(sql: Pick<PoolClient,"query">, id:string, progress:Progress) {
  if (progress.status!=="delivered" || progress.testMode) return false;
  await sql.query("BEGIN");
  try {
    const {rows:[order]}=await sql.query(`SELECT buyer_id FROM marketplace_orders WHERE id=$1
      AND state IN('paid','shipped') AND paid_at IS NOT NULL AND charge_id IS NOT NULL FOR UPDATE`,[id]);
    if (!order) { await sql.query("COMMIT"); return false; }
    let rowCount = 0;
    if (order.buyer_id) {
      const inserted=await sql.query(`INSERT INTO member_notification_events(id,member_id,kind,source_id,email_status)
        VALUES($1,$2,'order_delivery',$3,'skipped') ON CONFLICT(id) DO NOTHING`,
      [`order-delivery:${id}`,order.buyer_id,id]);
      rowCount=inserted.rowCount ?? 0;
    }
    await enqueueMarketplaceEmails(sql,id,"delivery_review");
    await sql.query("COMMIT");
    return !!rowCount;
  } catch(error) { await sql.query("ROLLBACK"); throw error; }
}

let started=false, busy=false;
export function startOrderDeliveryWorker() {
  if(started) return;
  started=true;
  const run=async()=>{
    if(busy || !process.env.EASYPOST_API_KEY) return;
    busy=true;
    let sql:PoolClient|undefined;
    try {
      sql=await pool.connect();
      // Recent, outstanding shipments only. Do not register old trackers or
      // backfill historical purchase emails. One durable delivery notice/order.
      const {rows}=await sql.query(`SELECT o.id,o.buyer_id FROM marketplace_orders o
        WHERE o.state IN('paid','shipped') AND o.paid_at IS NOT NULL AND o.tracking_number IS NOT NULL
        AND o.created_at>now()-interval '80 days'
        AND (o.tracking_checked_at IS NULL OR o.tracking_checked_at<=now()-interval '15 minutes')
        AND NOT EXISTS(
          SELECT 1 FROM member_notification_events e WHERE e.id='order-delivery:'||o.id)
        ORDER BY o.tracking_checked_at NULLS FIRST,o.created_at LIMIT 100`);
      for(const order of rows) {
        try {
          await withOrderTrackingLock(sql,order.id,async()=>{
            try {
              const progress=await orderTracking.forViewer(sql!,order.id,{id:order.buyer_id ?? "",admin:false,guestOrder:!order.buyer_id});
              if(await notifyCarrierDelivery(sql!,order.id,progress)) kickMemberNotifications();
            } finally {
              await sql!.query("UPDATE marketplace_orders SET tracking_checked_at=now() WHERE id=$1",[order.id]);
            }
          });
        } catch(error) { logger.warn({orderId:order.id,err:error},"Could not check order delivery; will retry"); }
      }
    } catch(error) { logger.error({err:error},"Delivery notification checks failed"); }
    finally { sql?.release();busy=false; }
  };
  setInterval(()=>void run(),15*60_000).unref();
  void run();
}
