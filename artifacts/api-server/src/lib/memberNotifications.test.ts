import assert from "node:assert/strict";
import { after, test } from "node:test";
import { pool } from "@workspace/db";
import {
  enqueueMessageNotification, enqueueSaleNotification, fanOutMemberPush,
  processMemberEmails, processMemberPush, notificationPayload,
  notificationStillRelevant,
} from "./memberNotifications";
import { validPushSubscription, type NotificationSql } from "./memberNotificationTransport";

after(()=>pool.end());
test("durable message and verified-sale notifications: privacy, coalescing, blocks, retry and device expiry",async()=>{
  const before=(await pool.query("SELECT count(*)::int n FROM collector_profiles")).rows[0].n;
  const client=await pool.connect();
  await client.query("BEGIN");
  const sql={query:async(text:string,values?:any[])=>{
    if(text==="BEGIN") return client.query("SAVEPOINT fanout");
    if(text==="COMMIT") return client.query("RELEASE SAVEPOINT fanout");
    if(text==="ROLLBACK") return client.query("ROLLBACK TO SAVEPOINT fanout");
    return client.query(text,values);
  }} as unknown as NotificationSql;
  try {
    for(const name of ["collector_profiles","member_conversations","member_messages","member_blocks",
      "member_notification_events","member_push_subscriptions","member_push_deliveries"]) {
      await client.query(`CREATE TEMP TABLE ${name}(LIKE public.${name} INCLUDING ALL) ON COMMIT DROP`);
    }
    await client.query("CREATE TEMP TABLE marketplace_orders(id text,seller_id text,state text,paid_at timestamptz) ON COMMIT DROP");
    await client.query(`INSERT INTO collector_profiles(id,name,email,phone) VALUES
      ('alice','Alice','alice@example.invalid','private'),('bob','Bob','bob@example.invalid','private')`);
    await client.query(`INSERT INTO member_conversations(id,member_one,member_two) VALUES('thread','alice','bob')`);
    await client.query(`INSERT INTO member_push_subscriptions(id,member_id,endpoint,p256dh,auth)
      VALUES('device','bob','https://fcm.googleapis.com/fcm/send/fixture','fixture','fixture')`);
    const message=async(id:number)=>{
      await client.query(`INSERT INTO member_messages(id,conversation_id,sender_id,body,client_nonce)
        VALUES($1,'thread','alice','PRIVATE MESSAGE BODY',$2)`,[id,`nonce-${id}`]);
      await enqueueMessageNotification(sql,"bob",id,"thread");
    };
    const sends:string[]=[],keys:string[]=[],pushes:any[]=[];
    const mail=async(_email:string,_thread:string,key:string)=>{sends.push(key);return `email-${sends.length}`;};
    const push=async(_device:any,payload:object)=>{pushes.push(payload);};
    await message(101);await message(102);
    await enqueueMessageNotification(sql,"bob",101,"thread");
    assert.equal((await client.query("SELECT count(*)::int n FROM member_notification_events")).rows[0].n,2,"repeated nonce/event does not duplicate");
    await processMemberEmails(sql,mail);
    assert.equal(sends.length,1,"an unread burst gets one email, not an email per keystroke");
    await processMemberEmails(sql,mail);assert.equal(sends.length,1);
    await fanOutMemberPush(sql);await fanOutMemberPush(sql);await processMemberPush(sql,push);
    assert.equal(pushes.length,2);
    assert.equal(pushes[0].tag,pushes[1].tag,"same conversation collapses to one device notification");
    assert(!JSON.stringify(pushes).includes("PRIVATE MESSAGE BODY"));
    assert(!JSON.stringify(pushes).includes("example.invalid"));
    await processMemberPush(sql,push);assert.equal(pushes.length,2);

    await message(103);
    await client.query("UPDATE member_conversations SET read_two=103");
    await fanOutMemberPush(sql);await processMemberEmails(sql,mail);await processMemberPush(sql,push);
    assert.equal(sends.length,1);assert.equal(pushes.length,2,"already-read messages do not alert");
    await message(104);
    await client.query("INSERT INTO member_blocks(blocker_id,blocked_id) VALUES('alice','bob')");
    await fanOutMemberPush(sql);await processMemberEmails(sql,mail);await processMemberPush(sql,push);
    assert.equal(pushes.length,2,"either-direction blocking suppresses pending alerts");
    await client.query("DELETE FROM member_blocks");
    await client.query("UPDATE collector_profiles SET email_messages=false WHERE id='bob'");
    await message(105);await processMemberEmails(sql,mail);
    assert.equal(sends.length,1,"message email opt-out is independent of push");

    await client.query("UPDATE collector_profiles SET email_messages=true WHERE id='bob'");
    await client.query("UPDATE member_notification_events SET email_sent_at=now()-interval '10 minutes' WHERE email_status='sent'");
    await message(106);await message(107);
    await processMemberEmails(sql,async(_e,_t,key)=>{keys.push(key);throw new Error("simulated lost email response");});
    assert.equal(keys.length,1,"uncertain email defers other events in the burst");
    await client.query("UPDATE member_notification_events SET email_next_attempt=now()-interval '1 second'");
    await processMemberEmails(sql,async(_e,_t,key)=>{keys.push(key);return "recovered";});
    assert.equal(keys.length,2);assert.equal(keys[0],keys[1],"uncertain retries retain the same Resend idempotency key");

    await client.query("INSERT INTO marketplace_orders VALUES('sale','bob','pending',NULL)");
    await enqueueSaleNotification(sql,"bob","sale");
    await fanOutMemberPush(sql);await processMemberPush(sql,push);
    assert(!pushes.some(p=>p.tag==="sale:sale"),"unverified payments cannot alert a sale");
    // Simulate the real trigger after payment confirmation, without a live Stripe call.
    await client.query("UPDATE marketplace_orders SET state='paid',paid_at=now()");
    await client.query("UPDATE member_push_deliveries SET status='pending' WHERE event_id='sale:sale'");
    await processMemberPush(sql,push);
    assert(pushes.some(p=>p.title==="You made a sale!"));
    assert.equal((await client.query("SELECT email_status FROM member_notification_events WHERE id='sale:sale'")).rows[0].email_status,"skipped","existing sale email sender is not duplicated");

    await message(108);await fanOutMemberPush(sql);
    await processMemberPush(sql,async()=>{throw Object.assign(new Error("expired"),{statusCode:410});});
    assert.equal((await client.query("SELECT count(*)::int n FROM member_push_subscriptions")).rows[0].n,0);
  } finally {await client.query("ROLLBACK");client.release();}
  assert.equal((await pool.query("SELECT count(*)::int n FROM collector_profiles")).rows[0].n,before,"real profiles and free spots untouched");
});

test("push data contains no message contents and subscriptions reject arbitrary network targets",()=>{
  const keys={p256dh:Buffer.concat([Buffer.from([4]),Buffer.alloc(64,1)]).toString("base64url"),auth:Buffer.alloc(16,2).toString("base64url")};
  assert(validPushSubscription({endpoint:"https://fcm.googleapis.com/fcm/send/fixture",keys}));
  for(const endpoint of ["http://fcm.googleapis.com/a","https://127.0.0.1/a","https://fcm.googleapis.com.attacker.example/a","https://fcm.googleapis.com:8443/a"]) {
    assert(!validPushSubscription({endpoint,keys}));
  }
  assert(!validPushSubscription({endpoint:"https://web.push.apple.com/a",keys:{...keys,auth:"bad"}}));
  assert.equal(notificationPayload({id:"x",member_id:"bob",kind:"message",source_id:"1",thread_id:"thread"}).url,"/messages/thread");
  const delivery=notificationPayload({id:"delivery",member_id:"bob",kind:"order_delivery",source_id:"order-1",thread_id:null});
  assert.match(delivery.body,/description|problems/i);
  assert.equal(delivery.url,"/orders?order=order-1");
  const issue=notificationPayload({id:"issue",member_id:"seller",kind:"order_issue",source_id:"order-1",thread_id:null});
  assert.equal(issue.url,"/orders?order=order-1");
  assert.doesNotMatch(issue.body,/funds are on hold/i,"must not claim a payout can be held after release");
  const ownerPurchase=notificationPayload({id:"owner-purchase",member_id:"owner",kind:"owner_marketplace_purchase",source_id:"order-1",thread_id:null});
  assert.equal(ownerPurchase.url,"/admin");
  assert.equal(ownerPurchase.tag,"owner-marketplace-purchase:order-1");
});

test("delivery reminder is suppressed if the buyer already accepted the item",async()=>{
  const delivered={buyer_id:"buyer",seller_id:"seller",state:"delivered",paid_at:new Date(),delivery_confirmed_by:"buyer"};
  const sql={query:async()=>({rows:[delivered]})} as unknown as NotificationSql;
  assert.equal(await notificationStillRelevant(sql,{id:"delivery",member_id:"buyer",kind:"order_delivery",source_id:"order-1",thread_id:null}),false);
  delivered.delivery_confirmed_by="owner";
  assert.equal(await notificationStillRelevant(sql,{id:"delivery",member_id:"buyer",kind:"order_delivery",source_id:"order-1",thread_id:null}),true);
});
