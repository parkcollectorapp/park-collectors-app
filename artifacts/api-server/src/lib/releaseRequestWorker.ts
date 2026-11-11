import { pool, type PoolClient } from '@workspace/db';
import { getStripeClient, stripeReady } from '../stripeClient';
import { ReleaseRequests } from './releaseRequests';
import { logger } from './logger';
import { sendReleaseRequestEmail } from './memberNotificationTransport';
import { notificationStillRelevant,kickMemberNotifications } from './memberNotifications';

export const RELEASE_REQUEST_RECOVERY_QUERY = `SELECT id,state FROM release_requests WHERE
    (state='checkout' AND checkout_session_id IS NOT NULL OR state IN ('refunding','refund_failed'))
      AND (retry_at IS NULL OR retry_at<=now())
    ORDER BY retry_at NULLS FIRST,created_at LIMIT 50`;
export async function processReleaseRequests() {
  if(!stripeReady()) return;
  // Resolve missed webhooks and initiated/pending refunds on every wake.
  // Never initiate cancellation based on age. Only recover owner-initiated refunds.
  const {rows}=await pool.query(RELEASE_REQUEST_RECOVERY_QUERY);
  for(const row of rows){
    const sql=await pool.connect();
    try{
      const service=new ReleaseRequests(sql,getStripeClient());
      if(row.state==='checkout') await service.sync(row.id);
      else await service.refund(row.id);
    }catch{
      await sql.query(`UPDATE release_requests SET retry_at=now()+interval '15 minutes',
        refund_error='Payment verification or refund needs retry; no success assumed.' WHERE id=$1`,[row.id]);
      logger.warn({requestId:row.id},'Release-request payment task will retry');
    }finally{sql.release();}
  }
  kickMemberNotifications();
}

export async function processReleaseRequestEmails(sql:Pick<PoolClient,'query'>,send=sendReleaseRequestEmail) {
  const {rows}=await sql.query(`SELECT e.*,p.email FROM member_notification_events e
    JOIN collector_profiles p ON p.id=e.member_id
    WHERE e.kind IN('release_request','release_request_update')
      AND e.email_status IN('pending','retry') AND e.email_next_attempt<=now()
    ORDER BY e.created_at LIMIT 20`);
  for(const event of rows){
    if(!await notificationStillRelevant(sql,event)){
      await sql.query("UPDATE member_notification_events SET email_status='skipped' WHERE id=$1",[event.id]);continue;
    }
    // Persist first-attempt time before crossing the provider boundary. Resend
    // idempotency is bounded; ambiguous old attempts require review, not resend.
    const {rows:[attempt]}=await sql.query(`UPDATE member_notification_events
      SET email_first_attempt=coalesce(email_first_attempt,now())
      WHERE id=$1 AND email_status IN('pending','retry') RETURNING email_first_attempt`,[event.id]);
    if(!attempt) continue;
    if(Date.now()-new Date(attempt.email_first_attempt).getTime()>23*3600_000){
      await sql.query("UPDATE member_notification_events SET email_status='review_required' WHERE id=$1",[event.id]);continue;
    }
    try{
      const providerId=await send(event.email,`collector-${event.id}`,event.kind==='release_request');
      await sql.query(`UPDATE member_notification_events SET email_status='sent',email_provider_id=$2,email_sent_at=now() WHERE id=$1`,[event.id,providerId]);
    }catch{
      await sql.query(`UPDATE member_notification_events SET email_status='retry',email_next_attempt=now()+interval '5 minutes' WHERE id=$1`,[event.id]);
    }
  }
}
let started=false,busy=false;
export function startReleaseRequestWorker() {
  if(started) return;started=true;
  const run=async()=>{
    if(busy) return;busy=true;
    try{
      await processReleaseRequests();
      await processReleaseRequestEmails(pool);
    }catch{logger.error('Release-request worker will retry on the next pass.');}
    finally{busy=false;}
  };
  setInterval(()=>void run(),60_000).unref();void run();
}
