import assert from "node:assert/strict";
import { after, mock, test } from "node:test";
import { once } from "node:events";
import express, { type Request } from "express";
import * as actualDb from "@workspace/db";
import webPush from "web-push";

const client=await actualDb.pool.connect();
await client.query("BEGIN");
for(const table of ["collector_profiles","member_push_keys","member_push_subscriptions","member_notification_events","member_push_deliveries"]) {
  await client.query(`CREATE TEMP TABLE ${table}(LIKE public.${table} INCLUDING ALL) ON COMMIT DROP`);
}
for(const id of ["alice","bob","pending"]) {
  await client.query(`INSERT INTO collector_profiles(id,name,email,phone,group_confirmed)
    VALUES($1,$1,$2,'private',true)`,[id,`${id}@example.invalid`]);
}
const adapter={query:async(text:string,values?:any[])=>{
  if(text==="BEGIN") return client.query("SAVEPOINT device");
  if(text==="COMMIT") return client.query("RELEASE SAVEPOINT device");
  if(text==="ROLLBACK") return client.query("ROLLBACK TO SAVEPOINT device");
  return client.query(text,values);
},release:()=>{}};
mock.module("@workspace/db",{namedExports:{...actualDb,pool:{query:adapter.query,connect:async()=>adapter}}});
mock.module(new URL("../lib/collectorAccess.ts",import.meta.url).href,{namedExports:{
  currentUserId:(req:Request)=>req.get("x-test-user")??null,
  isAdminEmail:()=>false,
}});
mock.module(new URL("../stripeClient.ts",import.meta.url).href,{namedExports:{stripeReady:()=>false}});
const {collectorProfileAccess}=await import("../lib/collectorProfileAccess");
const {default:notifications}=await import("./notifications");
const app=express();app.use(express.json());app.use("/api",collectorProfileAccess,notifications);
const server=app.listen(0);await once(server,"listening");
const base=`http://127.0.0.1:${(server.address() as {port:number}).port}/api/collectors/notifications`;
const request=(path="",user:string|null="alice",body?:unknown,method="POST")=>fetch(base+path,{
  method:body===undefined?"GET":method,headers:{"Content-Type":"application/json",...(user?{"x-test-user":user}:{})},
  ...(body===undefined?{}:{body:JSON.stringify(body)}),
});
after(async()=>{
  await new Promise<void>(resolve=>server.close(()=>resolve()));
  mock.restoreAll();await client.query("ROLLBACK");client.release();await actualDb.pool.end();
});
test("notification settings enforce ownership, retain keys, protect private keys, and work before subscription",async()=>{
  assert.equal((await request("",null)).status,401);
  assert.equal((await request("","missing")).status,403);
  const response=await request("","pending");
  assert.equal(response.status,200,"subscription-pending members can manage account notification settings");
  const data=await response.json() as {emailMessages:boolean;pushPublicKey:string};
  assert.deepEqual(Object.keys(data).sort(),["emailMessages","pushPublicKey"]);
  assert.equal(data.emailMessages,true);
  assert.equal((await (await request("","bob")).json() as typeof data).pushPublicKey,data.pushPublicKey,"signing identity persists across requests");
  await request("","alice",{emailMessages:false},"PUT");
  assert.equal((await client.query("SELECT email_messages FROM collector_profiles WHERE id='alice'")).rows[0].email_messages,false);
  assert.equal((await client.query("SELECT email_messages FROM collector_profiles WHERE id='bob'")).rows[0].email_messages,true);
});
test("read state persists, counts stay private, and no recipient can mark another recipient's alerts",async()=>{
  await client.query(`INSERT INTO member_notification_events(id,member_id,kind,source_id)
    VALUES('read-alice-1','alice','message','private-message'),
    ('read-alice-2','alice','sale','private-order'),('read-bob','bob','message','private-bob')`);
  const unread=async(user:string)=>{
    const response=await request("/unread-count?memberId=bob",user);
    assert.equal(response.status,200);
    assert.equal(response.headers.get("cache-control"),"private, no-store");
    return await response.json() as {unreadCount:number};
  };
  assert.deepEqual(await unread("alice"),{unreadCount:2});
  assert.deepEqual(await unread("bob"),{unreadCount:1});
  for(const user of [null,"missing"]) {
    const expected=user?403:401;
    assert.equal((await request("/unread-count",user)).status,expected);
    assert.equal((await request("/inbox/read-alice-1/read",user,{},"PUT")).status,expected);
    assert.equal((await request("/inbox/read-all",user,{})).status,expected);
  }
  assert.equal((await request("/inbox/read-bob/read","alice",{memberId:"bob"},"PUT")).status,404);
  assert.equal((await request("/inbox/missing/read","alice",{},"PUT")).status,404);
  const first=await request("/inbox/read-alice-1/read","alice",{},"PUT");
  assert.equal(first.status,200);
  const saved=await first.json() as {id:string;readAt:string};
  assert.equal(saved.id,"read-alice-1");assert.ok(Date.parse(saved.readAt));
  const again=await request("/inbox/read-alice-1/read","alice",{},"PUT");
  assert.deepEqual(await again.json(),saved,"idempotent read preserves timestamp");
  assert.deepEqual(await unread("alice"),{unreadCount:1});
  assert.deepEqual(await unread("bob"),{unreadCount:1});
  const history=await (await request("/inbox","alice")).json() as {total:number;items:{id:string;readAt:string|null;body:string}[]};
  assert.equal(history.total,2);
  assert.equal(history.items.find(e=>e.id===saved.id)?.readAt,saved.readAt);
  assert.ok(!JSON.stringify(history).includes("private-message"),"generic summaries exclude message content and source IDs");
  assert.equal((await request("/inbox/read-all","alice",{memberId:"bob"})).status,200);
  assert.deepEqual(await unread("alice"),{unreadCount:0});
  assert.deepEqual(await unread("bob"),{unreadCount:1});
  assert.equal((await client.query("SELECT count(*)::int AS n FROM member_notification_events WHERE id LIKE 'read-%'")).rows[0].n,3,"read actions never delete history");
  await client.query("INSERT INTO member_notification_events(id,member_id,kind,source_id) VALUES('read-new','alice','message','new')");
  assert.deepEqual(await unread("alice"),{unreadCount:1},"new arrivals stay unread");
  assert.equal((await client.query("SELECT read_at FROM member_notification_events WHERE id='read-bob'")).rows[0].read_at,null);
});
test("device endpoints are validated and a member cannot unsubscribe another account's device",async()=>{
  const keys={p256dh:webPush.generateVAPIDKeys().publicKey,auth:Buffer.alloc(16,1).toString("base64url")};
  const device={endpoint:"https://fcm.googleapis.com/fcm/send/fixture-device",keys};
  assert.equal((await request("/subscribe","alice",{...device,endpoint:"https://127.0.0.1/private"})).status,400);
  assert.equal((await request("/subscribe","alice",device)).status,200);
  assert.equal((await request("/subscribe","alice",device)).status,200);
  assert.equal((await client.query("SELECT count(*)::int n FROM member_push_subscriptions")).rows[0].n,1);
  await request("/unsubscribe","bob",{endpoint:device.endpoint});
  assert.equal((await client.query("SELECT count(*)::int n FROM member_push_subscriptions")).rows[0].n,1);
  // Possession of the same browser subscription after switching users moves it safely.
  assert.equal((await request("/subscribe","bob",device)).status,200);
  assert.equal((await client.query("SELECT member_id FROM member_push_subscriptions")).rows[0].member_id,"bob");
  await request("/unsubscribe","alice",{endpoint:device.endpoint});
  assert.equal((await client.query("SELECT count(*)::int n FROM member_push_subscriptions")).rows[0].n,1);
  await request("/unsubscribe","bob",{endpoint:device.endpoint});
  assert.equal((await client.query("SELECT count(*)::int n FROM member_push_subscriptions")).rows[0].n,0);
});
