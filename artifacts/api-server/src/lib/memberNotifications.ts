import { pool, type PoolClient } from "@workspace/db";
import { isAdminEmail } from "./collectorAccess";
import { logger } from "./logger";
import { sendCatalogReleaseEmail, sendMemberPush, sendMessageEmail, sendOfferEmail, sendWishlistEmail, type NotificationSql } from "./memberNotificationTransport";
import { wishlistListingStillRelevant } from "./wishlistListingAlerts";
import { notificationPayload } from "./notificationPresentation";
export { notificationPayload } from "./notificationPresentation";

type Event = { id: string; member_id: string; kind: string; source_id: string; thread_id: string | null };
export async function enqueueMessageNotification(sql: NotificationSql, memberId: string, messageId: number, threadId: string) {
  await sql.query(`INSERT INTO member_notification_events(id,member_id,kind,source_id,thread_id)
    VALUES($1,$2,'message',$3,$4) ON CONFLICT(id) DO NOTHING`,
  [`message:${messageId}`,memberId,String(messageId),threadId]);
}
export async function enqueueSaleNotification(sql: NotificationSql, memberId: string, orderId: string) {
  // The established marketplace email queue remains the sole sale-email sender.
  await sql.query(`INSERT INTO member_notification_events(id,member_id,kind,source_id,email_status)
    VALUES($1,$2,'sale',$3,'skipped') ON CONFLICT(id) DO NOTHING`,[`sale:${orderId}`,memberId,orderId]);
}

export async function notificationStillRelevant(sql: NotificationSql, event: Event) {
  if (event.kind === "order_assignment" || event.kind === "order_assignment_buyer" ||
      event.kind === "order_assignment_removed") {
    const { rows } = await sql.query(`SELECT 1 FROM marketplace_order_reassignments
      WHERE order_id=$1 AND $2 IN(previous_seller_id,new_seller_id) LIMIT 1`, [event.source_id,event.member_id]);
    if (rows.length) return true;
    const { rows: [buyer] } = await sql.query(`SELECT 1 FROM marketplace_order_reassignments r
      JOIN marketplace_orders o ON o.id=r.order_id
      WHERE r.order_id=$1 AND o.buyer_id=$2 LIMIT 1`, [event.source_id,event.member_id]);
    return !!buyer;
  }
  if (event.kind === "order_delivery" || event.kind === "order_issue") {
    const {rows:[order]}=await sql.query(`SELECT buyer_id,seller_id,state,paid_at,delivery_confirmed_by FROM marketplace_orders WHERE id=$1`,[event.source_id]);
    if (!order?.paid_at) return false;
    if (event.kind === "order_delivery") return order.buyer_id===event.member_id &&
      order.delivery_confirmed_by!==order.buyer_id && ["paid","shipped","delivered"].includes(order.state);
    const {rows:[profile]}=await sql.query("SELECT email FROM collector_profiles WHERE id=$1",[event.member_id]);
    return order.seller_id===event.member_id || (!!profile && isAdminEmail(profile.email));
  }
  if (event.kind === "owner_marketplace_purchase") {
    const { rows: [order] } = await sql.query(
      "SELECT paid_at FROM marketplace_orders WHERE id=$1", [event.source_id]);
    if (!order?.paid_at) return false;
    const { rows: [profile] } = await sql.query(
      "SELECT email FROM collector_profiles WHERE id=$1", [event.member_id]);
    return !!profile && isAdminEmail(profile.email ?? "");
  }
  if(event.kind==='release_announcement'){
    const {rows:buckets}=await sql.query(`SELECT 1 FROM buckets b JOIN collector_profiles p ON p.id=$2
      WHERE b.id=$1 AND p.group_confirmed=true`,[event.source_id,event.member_id]);
    if(buckets.length)return true;
    const {rows:references}=await sql.query(`SELECT 1 FROM reference_catalog_additions r
      JOIN collector_profiles p ON p.id=$2 WHERE r.id=$1 AND p.group_confirmed=true`,
    [event.source_id,event.member_id]);
    return references.length>0;
  }
  if (event.kind === "catalog_submission_update") {
    const [status, submissionId] = event.source_id.split(":", 2);
    const { rows } = await sql.query(
      `SELECT 1 FROM catalog_item_submissions
       WHERE id=$1 AND member_id=$2 AND status=$3 LIMIT 1`,
      [submissionId, event.member_id, status],
    );
    return rows.length > 0;
  }
  if(event.kind==='release_request'||event.kind==='release_request_update'){
    const {rows:[request]}=await sql.query(`SELECT 1 FROM release_requests r
      JOIN collector_profiles p ON p.id=$2 WHERE r.id=$1 AND p.group_confirmed=true AND
      (($3='release_request' AND p.member_type='Disney Shopper' AND p.id<>r.buyer_id AND r.state='open' AND NOT (p.id=ANY(r.declined_by)))
      OR ($3='release_request_update' AND r.buyer_id=p.id))`,[event.source_id,event.member_id,event.kind]);
    return !!request;
  }
  if (event.kind === "wishlist") return wishlistListingStillRelevant(sql,event.source_id,event.member_id);
  if (event.kind === "offer") {
    const {rows:[offer]} = await sql.query(`SELECT 1 FROM marketplace_offers o WHERE o.id=$1
      AND $2 IN(o.buyer_id,o.seller_id) AND NOT EXISTS(SELECT 1 FROM member_blocks b WHERE
        (b.blocker_id=o.buyer_id AND b.blocked_id=o.seller_id) OR (b.blocker_id=o.seller_id AND b.blocked_id=o.buyer_id))`,
    [event.source_id,event.member_id]);
    return !!offer;
  }
  if (event.kind === "sale") {
    const {rows:[order]}=await sql.query(`SELECT seller_id,state,paid_at FROM marketplace_orders WHERE id=$1`,[event.source_id]);
    return !!order && order.seller_id===event.member_id && !!order.paid_at &&
      ["paid","shipped","delivered","released"].includes(order.state);
  }
  const {rows:[message]}=await sql.query(`SELECT m.id FROM member_messages m
    JOIN member_conversations c ON c.id=m.conversation_id
    WHERE m.id=$1 AND c.id=$2 AND $3 IN(c.member_one,c.member_two) AND m.sender_id<>$3
      AND m.id>CASE WHEN c.member_one=$3 THEN c.read_one ELSE c.read_two END
      AND NOT EXISTS(SELECT 1 FROM member_blocks b WHERE
        (b.blocker_id=$3 AND b.blocked_id=m.sender_id) OR (b.blocker_id=m.sender_id AND b.blocked_id=$3))`,
  [event.source_id,event.thread_id,event.member_id]);
  return !!message;
}

export async function fanOutMemberPush(sql: NotificationSql) {
  await sql.query("BEGIN");
  try {
    const {rows}=await sql.query(`SELECT id,member_id,created_at FROM member_notification_events
      WHERE push_queued=false ORDER BY created_at LIMIT 100 FOR UPDATE SKIP LOCKED`);
    for (const event of rows) {
      await sql.query(`INSERT INTO member_push_deliveries(id,event_id,subscription_id)
        SELECT $1||':'||s.id,$1,s.id FROM member_push_subscriptions s
        JOIN member_notification_events e ON e.id=$1
        WHERE s.member_id=$2 AND s.created_at<=e.created_at ON CONFLICT(id) DO NOTHING`,
      [event.id,event.member_id]);
      await sql.query("UPDATE member_notification_events SET push_queued=true WHERE id=$1",[event.id]);
    }
    await sql.query("COMMIT");
  } catch (error) { await sql.query("ROLLBACK"); throw error; }
}

export async function processCatalogReleaseEmails(
  sql: NotificationSql,
  send=sendCatalogReleaseEmail,
) {
  const {rows}=await sql.query(`SELECT e.id,e.member_id,e.kind,e.source_id,e.thread_id,e.email_first_attempt,
      p.email,p.release_emails,
      COALESCE(b.name,r.name) AS item_name,
      COALESCE(r.category,'buckets') AS item_category,
      COALESCE(b.park,r.location,'Disney parks') AS item_location,
      COALESCE(b.release_date::text,r.release_date) AS release_date,
      a.source AS announcement_source,a.article_url AS announcement_article_url,
      a.retail_price_cents AS announcement_retail_price_cents,
      a.listing_price_cents AS announcement_listing_price_cents,
      a.listing_id AS announcement_listing_id
    FROM member_notification_events e
    JOIN collector_profiles p ON p.id=e.member_id
    LEFT JOIN buckets b ON e.source_id=b.id
    LEFT JOIN reference_catalog_additions r ON e.source_id=r.id
    LEFT JOIN bucket_announcement_log a ON a.bucket_id=b.id
    WHERE e.kind='release_announcement' AND e.email_status IN('pending','retry')
      AND e.email_next_attempt<=now() ORDER BY e.created_at,e.id LIMIT 30`);
  for(const event of rows) {
    if(!event.release_emails||!event.email?.trim()||!event.item_name||
      !await notificationStillRelevant(sql,event)) {
      await sql.query("UPDATE member_notification_events SET email_status='skipped' WHERE id=$1",[event.id]);
      continue;
    }
    if(event.email_first_attempt&&Date.now()-new Date(event.email_first_attempt).getTime()>23*3600_000) {
      await sql.query(`UPDATE member_notification_events SET email_status='failed',
        email_error='Release email exceeded safe retry window.' WHERE id=$1`,[event.id]);
      continue;
    }
    await sql.query("UPDATE member_notification_events SET email_first_attempt=COALESCE(email_first_attempt,now()) WHERE id=$1",[event.id]);
    try {
      const providerId=await send(event.email,{
        name:event.item_name,category:event.item_category,location:event.item_location,
        releaseDate:event.release_date,path:event.thread_id||'/releases',
        ...(event.announcement_article_url ? { announcement: {
          sourceName: ({
            "disneyparksblog.com": "Disney Parks Blog",
            "disneyfoodblog.com": "Disney Food Blog",
            "wdwnt.com": "WDWNT",
            "mickeyviews.com": "Mickey Views",
          } as Record<string, string>)[event.announcement_source] ?? event.announcement_source,
          articleUrl: event.announcement_article_url,
          retailPriceCents: event.announcement_retail_price_cents == null ? null : Number(event.announcement_retail_price_cents),
          listingPriceCents: event.announcement_listing_price_cents == null ? null : Number(event.announcement_listing_price_cents),
          listingId: event.announcement_listing_id == null ? null : Number(event.announcement_listing_id),
        } } : {}),
      },`collector-${event.id}`);
      await sql.query(`UPDATE member_notification_events SET email_status='sent',email_sent_at=now(),
        email_provider_id=$2,email_error=NULL WHERE id=$1`,[event.id,providerId]);
    } catch {
      await sql.query(`UPDATE member_notification_events SET email_status='retry',
        email_error='Release email could not be confirmed.',email_next_attempt=now()+interval '5 minutes'
        WHERE id=$1`,[event.id]);
      logger.warn("Release email could not be confirmed; durable retry scheduled");
    }
  }
}

export async function processMemberEmails(sql: NotificationSql, send=sendMessageEmail) {
  await processCatalogReleaseEmails(sql);
  await processWishlistEmails(sql);
  await processOfferEmails(sql);
  const {rows}=await sql.query(`SELECT e.*,p.email,p.email_messages FROM member_notification_events e
    JOIN collector_profiles p ON p.id=e.member_id WHERE e.kind='message'
      AND e.email_status IN('pending','retry') AND e.email_next_attempt<=now()
      ORDER BY (e.email_first_attempt IS NULL),e.created_at,e.id LIMIT 30`);
  for(const event of rows) {
    if(!event.email_messages || !event.email?.trim() || !await notificationStillRelevant(sql,event)) {
      await sql.query("UPDATE member_notification_events SET email_status='skipped' WHERE id=$1",[event.id]); continue;
    }
    if(event.email_first_attempt && Date.now()-new Date(event.email_first_attempt).getTime()>23*3600_000) {
      await sql.query(`UPDATE member_notification_events SET email_status='failed',
        email_error='Uncertain email exceeded safe retry window; owner review required.' WHERE id=$1`,[event.id]); continue;
    }
    const {rows:[recent]}=await sql.query(`SELECT max(email_sent_at) sent FROM member_notification_events
      WHERE member_id=$1 AND thread_id=$2 AND email_status='sent' AND email_sent_at>now()-interval '5 minutes'`,
    [event.member_id,event.thread_id]);
    if(recent?.sent) {
      await sql.query("UPDATE member_notification_events SET email_next_attempt=$2 WHERE id=$1",
        [event.id,new Date(new Date(recent.sent).getTime()+300_000)]); continue;
    }
    // Another event from this same batch may already have covered this message.
    const {rows:[current]}=await sql.query("SELECT email_status,email_next_attempt FROM member_notification_events WHERE id=$1",[event.id]);
    if(!["pending","retry"].includes(current?.email_status) || new Date(current.email_next_attempt).getTime()>Date.now()) continue;
    const cutoff=new Date();
    await sql.query("UPDATE member_notification_events SET email_first_attempt=COALESCE(email_first_attempt,now()) WHERE id=$1",[event.id]);
    try {
      const providerId=await send(event.email,event.thread_id,`collector-${event.id}`);
      await sql.query(`UPDATE member_notification_events SET email_status='sent',email_sent_at=now(),
        email_provider_id=$2,email_error=NULL WHERE id=$1`,[event.id,providerId]);
      await sql.query(`UPDATE member_notification_events SET email_status='coalesced',email_provider_id=$4
        WHERE member_id=$1 AND thread_id=$2 AND id<>$3 AND created_at<=$5 AND email_status IN('pending','retry')`,
      [event.member_id,event.thread_id,event.id,providerId,cutoff]);
    } catch {
      await sql.query(`UPDATE member_notification_events SET email_status='retry',
        email_error='Message email could not be confirmed; queued for retry.',email_next_attempt=now()+interval '1 minute' WHERE id=$1`,[event.id]);
      await sql.query(`UPDATE member_notification_events SET email_next_attempt=GREATEST(email_next_attempt,now()+interval '1 minute')
        WHERE member_id=$1 AND thread_id=$2 AND email_status IN('pending','retry')`,[event.member_id,event.thread_id]);
      logger.warn("Message email could not be confirmed; durable retry scheduled");
    }
  }
}

export async function processWishlistEmails(sql: NotificationSql, send=sendWishlistEmail) {
  const {rows}=await sql.query(`SELECT e.*,p.email FROM member_notification_events e
    JOIN collector_profiles p ON p.id=e.member_id WHERE e.kind='wishlist'
      AND e.email_status IN('pending','retry') AND e.email_next_attempt<=now()
      ORDER BY e.created_at,e.id LIMIT 30`);
  for (const event of rows) {
    if (!event.email?.trim() || !await notificationStillRelevant(sql,event)) {
      await sql.query("UPDATE member_notification_events SET email_status='skipped' WHERE id=$1",[event.id]); continue;
    }
    if (event.email_first_attempt && Date.now()-new Date(event.email_first_attempt).getTime()>23*3600_000) {
      await sql.query("UPDATE member_notification_events SET email_status='failed',email_error='Wishlist email exceeded safe retry window.' WHERE id=$1",[event.id]); continue;
    }
    await sql.query("UPDATE member_notification_events SET email_first_attempt=COALESCE(email_first_attempt,now()) WHERE id=$1",[event.id]);
    try {
      const provider=await send(event.email,event.source_id,`collector-${event.id}`);
      await sql.query(`UPDATE member_notification_events SET email_status='sent',email_sent_at=now(),
        email_provider_id=$2,email_error=NULL WHERE id=$1`,[event.id,provider]);
    } catch {
      await sql.query(`UPDATE member_notification_events SET email_status='retry',
        email_error='Wishlist email could not be confirmed; queued for retry.',
        email_next_attempt=now()+interval '1 minute' WHERE id=$1`,[event.id]);
      logger.warn("Wishlist email could not be confirmed; durable retry scheduled");
    }
  }
}

export async function processOfferEmails(sql: NotificationSql, send=sendOfferEmail) {
  const {rows} = await sql.query(`SELECT e.*,p.email FROM member_notification_events e
    JOIN collector_profiles p ON p.id=e.member_id WHERE e.kind='offer'
    AND e.email_status IN('pending','retry') AND e.email_next_attempt<=now() ORDER BY e.created_at LIMIT 30`);
  for (const event of rows) {
    if (!event.email || !await notificationStillRelevant(sql,event)) {
      await sql.query("UPDATE member_notification_events SET email_status='skipped' WHERE id=$1",[event.id]); continue;
    }
    if(event.email_first_attempt && Date.now()-new Date(event.email_first_attempt).getTime()>23*3600_000) {
      await sql.query("UPDATE member_notification_events SET email_status='failed' WHERE id=$1",[event.id]); continue;
    }
    await sql.query("UPDATE member_notification_events SET email_first_attempt=coalesce(email_first_attempt,now()) WHERE id=$1",[event.id]);
    try {
      const provider = await send(event.email,`collector-${event.id}`);
      await sql.query(`UPDATE member_notification_events SET email_status='sent',email_sent_at=now(),
        email_provider_id=$2,email_error=NULL WHERE id=$1`,[event.id,provider]);
    } catch {
      await sql.query(`UPDATE member_notification_events SET email_status='retry',email_error='Offer email could not be confirmed.',
        email_next_attempt=now()+interval '1 minute' WHERE id=$1`,[event.id]);
    }
  }
}

export async function processMemberPush(sql: NotificationSql, send=(device:any,payload:object)=>sendMemberPush(sql,device,payload)) {
  const {rows}=await sql.query(`SELECT d.id delivery_id,d.attempts,e.*,s.endpoint,s.p256dh,s.auth,s.id subscription_id
    FROM member_push_deliveries d JOIN member_notification_events e ON e.id=d.event_id
    JOIN member_push_subscriptions s ON s.id=d.subscription_id AND s.member_id=e.member_id
    WHERE d.status IN('pending','retry') AND d.next_attempt<=now() ORDER BY e.created_at LIMIT 50`);
  for(const event of rows) {
    if(Date.now()-new Date(event.created_at).getTime()>86400_000 || !await notificationStillRelevant(sql,event)) {
      await sql.query("UPDATE member_push_deliveries SET status='skipped' WHERE id=$1",[event.delivery_id]); continue;
    }
    await sql.query("UPDATE member_push_deliveries SET attempts=attempts+1 WHERE id=$1",[event.delivery_id]);
    try {
      await send(event,notificationPayload(event));
      await sql.query("UPDATE member_push_deliveries SET status='sent',last_error=NULL WHERE id=$1",[event.delivery_id]);
    } catch(error) {
      const status=(error as {statusCode?:number}).statusCode;
      if(status===404 || status===410) {
        await sql.query("DELETE FROM member_push_subscriptions WHERE id=$1",[event.subscription_id]);
      } else {
        const failed=event.attempts>=7 || (status && status>=400 && status<500 && status!==429);
        await sql.query(`UPDATE member_push_deliveries SET status=$2,last_error=$3,
          next_attempt=now()+make_interval(secs=>$4) WHERE id=$1`,
        [event.delivery_id,failed?"failed":"retry","Push delivery could not be confirmed.",Math.min(3600,15*2**event.attempts)]);
      }
    }
  }
}

const busy={email:false,push:false};
let started=false;
async function runChannel(channel:"email"|"push") {
  if(busy[channel]) return; busy[channel]=true;
  let sql:PoolClient|undefined,locked=false;
  const lock=channel==="email"?766231941:766231942;
  try {
    sql=await pool.connect();
    locked=(await sql.query("SELECT pg_try_advisory_lock($1) locked",[lock])).rows[0].locked;
    if(!locked) return;
    if(channel==="email") await processMemberEmails(sql);
    else {await fanOutMemberPush(sql); await processMemberPush(sql);}
  } finally {
    let discard=false;
    try {if(locked) await sql?.query("SELECT pg_advisory_unlock($1)",[lock]);}
    catch {discard=true;logger.warn("Notification lock cleanup failed; connection discarded");}
    sql?.release(discard); busy[channel]=false;
  }
}
export async function runMemberNotifications() {
  await Promise.all([runChannel("email"),runChannel("push")]);
}
export function kickMemberNotifications() {
  void runMemberNotifications().catch(()=>logger.warn("Member notification worker could not finish; automatic retry scheduled"));
}
export function startMemberNotificationWorker() {
  if(started) return; started=true;
  kickMemberNotifications(); setInterval(kickMemberNotifications,15000).unref();
}
