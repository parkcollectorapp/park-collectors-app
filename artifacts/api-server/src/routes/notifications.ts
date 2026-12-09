import { Router } from "express";
import { pool } from "@workspace/db";
import { currentUserId } from "../lib/collectorAccess";
import { notificationKeys, pushEndpointId, validPushSubscription } from "../lib/memberNotificationTransport";
import {
  UpdateMemberNotificationSettingsBody, SubscribeMemberPushBody, UnsubscribeMemberPushBody,
} from "@workspace/api-zod";
import { logger } from "../lib/logger";
import { notificationPayload } from "../lib/notificationPresentation";
import {
  GetMemberNotificationInboxQueryParams, GetMemberNotificationInboxResponse, GetMemberNotificationUnreadCountResponse,
  MarkMemberNotificationReadParams, MarkMemberNotificationReadResponse,
  MarkAllMemberNotificationsReadResponse,
} from "@workspace/api-zod";

const router=Router();
router.use("/collectors/notifications",async(req,res,next)=>{
  if(res.headersSent) return;
  res.setHeader("Cache-Control","private, no-store");
  const member=currentUserId(req);
  if(!member) {res.status(401).json({error:"Sign in to view your notifications."});return;}
  if(req.get("Sec-Fetch-Site")==="cross-site") {res.status(403).json({error:"Open notifications in the app."});return;}
  try {
    const {rows:[profile]}=await pool.query("SELECT id FROM collector_profiles WHERE id=$1 AND group_confirmed=true",[member]);
    if(!profile) {res.status(403).json({error:"Complete your collector profile first."});return;}
    next();
  } catch {res.status(503).json({error:"Notifications are temporarily unavailable."});}
});
async function settings(member:string) {
  const {rows:[profile]}=await pool.query("SELECT email_messages FROM collector_profiles WHERE id=$1",[member]);
  const keys=await notificationKeys(pool);
  return {emailMessages:profile.email_messages,pushPublicKey:keys.public_key};
}
router.get("/collectors/notifications",async(req,res)=>{
  try {res.json(await settings(currentUserId(req)!));}
  catch {res.status(503).json({error:"Could not load notification settings. Please try again."});}
});
router.get("/collectors/notifications/inbox",async(req,res)=>{
  const parsed=GetMemberNotificationInboxQueryParams.safeParse(req.query);
  if(!parsed.success){res.status(400).json({error:"Choose a valid notifications page or box."});return;}
  const offset=parsed.data.offset??0;
  const status=parsed.data.status??"all";
  const readFilter=status==="unread"?" AND read_at IS NULL":status==="read"?" AND read_at IS NOT NULL":"";
  const member=currentUserId(req)!;
  try{
    const [events,count]=await Promise.all([
      pool.query<{id:string;member_id:string;kind:string;source_id:string;thread_id:string|null;created_at:Date;read_at:Date|null;announcement_name:string|null;announcement_category:string|null}>(
        `SELECT e.id,e.member_id,e.kind,e.source_id,e.thread_id,e.created_at,e.read_at,
          COALESCE(b.name,r.name) AS announcement_name,COALESCE(r.category,'buckets') AS announcement_category
         FROM member_notification_events e
         LEFT JOIN buckets b ON e.kind='release_announcement' AND e.source_id=b.id
         LEFT JOIN reference_catalog_additions r ON e.kind='release_announcement' AND e.source_id=r.id
         WHERE e.member_id=$1${readFilter.replaceAll('read_at', 'e.read_at')} ORDER BY e.created_at DESC,e.id DESC LIMIT 30 OFFSET $2`,[member,offset]),
      pool.query<{total:number}>(`SELECT count(*)::int AS total FROM member_notification_events WHERE member_id=$1${readFilter}`,[member]),
    ]);
    const items=events.rows.map(event=>{
      const {title,body,url}=notificationPayload(event);
      return{id:event.id,kind:event.kind,title,body,url,createdAt:event.created_at.toISOString(),readAt:event.read_at?.toISOString()??null};
    });
    res.json(GetMemberNotificationInboxResponse.parse({items,total:count.rows[0].total}));
  }catch{res.status(503).json({error:"Your notifications could not be loaded. Please try again."});}
});
router.get("/collectors/notifications/unread-count",async(req,res)=>{
  try{
    const {rows:[count]}=await pool.query<{unread_count:number}>(
      "SELECT count(*)::int AS unread_count FROM member_notification_events WHERE member_id=$1 AND read_at IS NULL",
      [currentUserId(req)!]);
    res.json(GetMemberNotificationUnreadCountResponse.parse({unreadCount:count.unread_count}));
  }catch{res.status(503).json({error:"Your unread notification count could not be loaded."});}
});
router.put("/collectors/notifications/inbox/:id/read",async(req,res)=>{
  const params=MarkMemberNotificationReadParams.safeParse(req.params);
  if(!params.success){res.status(400).json({error:"Choose a valid notification."});return;}
  try{
    const {rows:[event]}=await pool.query<{id:string;read_at:Date}>(
      `UPDATE member_notification_events SET read_at=COALESCE(read_at,now())
       WHERE member_id=$1 AND id=$2 RETURNING id,read_at`,[currentUserId(req)!,params.data.id]);
    if(!event){res.status(404).json({error:"Notification not found."});return;}
    res.json(MarkMemberNotificationReadResponse.parse({id:event.id,readAt:event.read_at.toISOString()}));
  }catch{res.status(503).json({error:"Read status could not be saved. Please try again."});}
});
router.post("/collectors/notifications/inbox/read-all",async(req,res)=>{
  try{
    await pool.query(`UPDATE member_notification_events SET read_at=now()
      WHERE member_id=$1 AND read_at IS NULL`,[currentUserId(req)!]);
    res.json(MarkAllMemberNotificationsReadResponse.parse({success:true}));
  }catch{res.status(503).json({error:"Read status could not be saved. Please try again."});}
});
router.put("/collectors/notifications",async(req,res)=>{
  const parsed=UpdateMemberNotificationSettingsBody.safeParse(req.body);
  if(!parsed.success) {res.status(400).json({error:"Choose a valid email preference."});return;}
  try {
    await pool.query("UPDATE collector_profiles SET email_messages=$2 WHERE id=$1",[currentUserId(req)!,parsed.data.emailMessages]);
    res.json(await settings(currentUserId(req)!));
  } catch {res.status(503).json({error:"Could not confirm your notification preference. Please retry."});}
});
router.post("/collectors/notifications/subscribe",async(req,res)=>{
  const parsed=SubscribeMemberPushBody.safeParse(req.body);
  if(!parsed.success || !validPushSubscription(parsed.data)) {res.status(400).json({error:"This device did not provide a valid push subscription."});return;}
  const member=currentUserId(req)!,data=parsed.data,id=pushEndpointId(data.endpoint);
  const client=await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",[`push-devices:${member}`]);
    const {rows:[limit]}=await client.query("SELECT count(*)::int n FROM member_push_subscriptions WHERE member_id=$1 AND id<>$2",[member,id]);
    if(limit.n>=10) {await client.query("ROLLBACK");res.status(409).json({error:"You already have 10 notification devices. Disable another device first."});return;}
    await client.query(`DELETE FROM member_push_deliveries WHERE subscription_id=$1 AND
      EXISTS(SELECT 1 FROM member_push_subscriptions WHERE id=$1 AND member_id<>$2)`,[id,member]);
    await client.query(`INSERT INTO member_push_subscriptions(id,member_id,endpoint,p256dh,auth)
      VALUES($1,$2,$3,$4,$5) ON CONFLICT(id) DO UPDATE SET member_id=excluded.member_id,
      p256dh=excluded.p256dh,auth=excluded.auth,
      created_at=CASE WHEN member_push_subscriptions.member_id=excluded.member_id
        THEN member_push_subscriptions.created_at ELSE now() END`,[id,member,data.endpoint,data.keys.p256dh,data.keys.auth]);
    await client.query("COMMIT");
    res.json({success:true});
  } catch {
    await client.query("ROLLBACK");
    logger.warn("Device notification registration failed");
    res.status(503).json({error:"Could not enable notifications for this device. Please retry."});
  } finally {client.release();}
});
router.post("/collectors/notifications/unsubscribe",async(req,res)=>{
  const parsed=UnsubscribeMemberPushBody.safeParse(req.body);
  if(!parsed.success) {res.status(400).json({error:"Choose a valid device subscription."});return;}
  try {
    await pool.query("DELETE FROM member_push_subscriptions WHERE id=$1 AND member_id=$2",
      [pushEndpointId(parsed.data.endpoint),currentUserId(req)!]);
    res.json({success:true});
  } catch {res.status(503).json({error:"Could not confirm notifications were disabled. Please retry."});}
});
export default router;
