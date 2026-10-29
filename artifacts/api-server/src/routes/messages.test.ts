import assert from "node:assert/strict";
import { once } from "node:events";
import { after, mock, test } from "node:test";
import express, { type Request } from "express";
import { drizzle } from "drizzle-orm/node-postgres";
import * as actualDb from "@workspace/db";

const client=await actualDb.pool.connect();
await client.query("BEGIN");
for(const table of ["collector_profiles","member_conversations","member_messages","member_blocks","member_chat_reports","member_notification_events"]) {
  await client.query(`CREATE TEMP TABLE ${table} (LIKE public.${table} INCLUDING DEFAULTS INCLUDING INDEXES) ON COMMIT DROP`);
}
await client.query("SET LOCAL search_path=pg_temp,public");
await client.query("CREATE TEMP SEQUENCE chat_fixture_ids");
for(const table of ["member_messages","member_chat_reports"])
  await client.query(`ALTER TABLE ${table} ALTER COLUMN id SET DEFAULT nextval('pg_temp.chat_fixture_ids')`);
for(const id of ["alice","bob","outsider","owner","pending"]) {
  await client.query(`INSERT INTO collector_profiles(id,name,email,phone,free_access_until,group_confirmed,wishlist_private)
    VALUES($1,$1,$2,'private-phone',CASE WHEN $3 THEN now()+interval '1 year' ELSE NULL END,true,true)`,[id,`${id}@example.invalid`,id!=="pending"]);
}
// Production methods own transactions; turn those into real savepoints inside
// this rollback-only fixture. Never commit test data or consume member spots.
const adapter={
  query:async(text:string,values?:unknown[])=>{
    if(text==="BEGIN") return client.query("SAVEPOINT chat_operation");
    if(text==="COMMIT") return client.query("RELEASE SAVEPOINT chat_operation");
    if(text==="ROLLBACK") return client.query("ROLLBACK TO SAVEPOINT chat_operation");
    return client.query(text,values);
  },
  release:()=>{},
};
mock.module("@workspace/db",{namedExports:{
  ...actualDb,db:drizzle(client),pool:{query:adapter.query,connect:async()=>adapter},
}});
mock.module(new URL("../lib/collectorAccess.ts",import.meta.url).href,{namedExports:{
  currentUserId:(req:Request)=>req.get("x-test-user")??null,
  isAdminEmail:(email:string)=>email==="owner@example.invalid",
}});
mock.module(new URL("../stripeClient.ts",import.meta.url).href,{namedExports:{stripeReady:()=>false}});
const {membershipAccess}=await import("../lib/membershipAccess");
const {default:messagesRouter}=await import("./messages");
const app=express();app.use(express.json());app.use("/api",membershipAccess,messagesRouter);
const server=app.listen(0);await once(server,"listening");
const base=`http://127.0.0.1:${(server.address() as {port:number}).port}/api/collectors/messages`;
const request=(path:string,user:string|null="alice",body?:unknown)=>fetch(`${base}${path}`,{
  method:body===undefined?"GET":"POST",
  headers:{"Content-Type":"application/json",...(user?{"x-test-user":user}:{})},
  ...(body===undefined?{}:{body:JSON.stringify(body)}),
});
after(async()=>{
  await new Promise<void>(resolve=>server.close(()=>resolve()));
  mock.restoreAll();await client.query("ROLLBACK");client.release();await actualDb.pool.end();
});

test("private persisted chat: auth, two-party authorization, unread/history, blocks and owner reports",async()=>{
  assert.equal((await request("/conversations",null)).status,401);
  assert.equal((await request("/conversations","missing-profile")).status,403);
  assert.equal((await request("/conversations","pending")).status,402);
  const directory=await (await request("/members?q=bob")).json() as Record<string,unknown>[];
  assert.deepEqual(directory,[{id:"bob",name:"bob",freeYearMember:true}]);
  assert.ok(!JSON.stringify(directory).includes("example.invalid"));
  assert.equal((await request("/conversations","alice",{memberId:"pending"})).status,403);
  assert.equal((await request("/conversations","alice",{memberId:"alice"})).status,400);
  let response=await request("/conversations","alice",{memberId:"bob"});
  assert.equal(response.status,200);
  const conversation=await response.json() as {id:string;member:{id:string};unreadCount:number};
  const id=conversation.id;
  const reversed=await (await request("/conversations","bob",{memberId:"alice"})).json() as {id:string};
  assert.equal(reversed.id,id,"pair is deduplicated even when started in reverse order");
  for(const [path,body] of [
    [`/conversations/${id}`,undefined],
    [`/conversations/${id}/history`,{before:999}],
    [`/conversations/${id}/messages`,{body:"intrusion",clientNonce:"intrusion"}],
    [`/conversations/${id}/read`,{throughId:999}],
    [`/conversations/${id}/report`,{reason:"intrusion"}],
  ] as const) assert.equal((await request(path,"outsider",body)).status,404);
  response=await request(`/conversations/${id}/messages`,"alice",{body:"Hello collector",clientNonce:"retry-once"});
  assert.equal(response.status,201);
  const first=await response.json() as {id:number};
  const repeated=await (await request(`/conversations/${id}/messages`,"alice",{body:"Hello collector",clientNonce:"retry-once"})).json() as {id:number};
  assert.equal(repeated.id,first.id);
  let list=await (await request("/conversations","bob")).json() as {unreadCount:number}[];
  assert.equal(list[0].unreadCount,1);
  await request(`/conversations/${id}/read`,"bob",{throughId:2147483647});
  list=await (await request("/conversations","bob")).json() as {unreadCount:number}[];
  assert.equal(list[0].unreadCount,1,"future read cursor cannot hide unread arrivals");
  await request(`/conversations/${id}/read`,"bob",{throughId:first.id});
  list=await (await request("/conversations","bob")).json() as {unreadCount:number}[];
  assert.equal(list[0].unreadCount,0);
  await request("/blocks","bob",{memberId:"alice",blocked:true});
  assert.equal((await request(`/conversations/${id}/messages`,"alice",{body:"blocked",clientNonce:"blocked1"})).status,403);
  assert.equal((await request(`/conversations/${id}/messages`,"bob",{body:"blocked",clientNonce:"blocked2"})).status,403);
  assert.equal((await request("/conversations","alice",{memberId:"bob"})).status,403);
  const blockedThread=await (await request(`/conversations/${id}`)).json() as {conversation:{blockedByThem:boolean};messages:unknown[]};
  assert.equal(blockedThread.conversation.blockedByThem,true);
  assert.equal(blockedThread.messages.length,1,"blocking retains history");
  await request("/blocks","alice",{memberId:"bob",blocked:false});
  assert.equal((await request(`/conversations/${id}/messages`,"alice",{body:"still blocked",clientNonce:"blocked3"})).status,403);
  await request("/blocks","bob",{memberId:"alice",blocked:false});
  assert.equal((await request(`/conversations/${id}/messages`,"bob",{body:"Welcome back",clientNonce:"reply1"})).status,201);
  assert.equal((await request(`/conversations/${id}/messages`,"alice",{body:"   ",clientNonce:"blank"})).status,400);
  assert.equal((await request(`/conversations/${id}/messages`,"alice",{body:"x".repeat(4001),clientNonce:"long"})).status,400);
  assert.equal((await request(`/conversations/${id}/report`,"alice",{reason:"Please review this conversation."})).status,200);
  assert.equal((await request("/reports","bob")).status,403);
  const reports=await (await request("/reports","owner")).json() as {reason:string;messages:unknown[]}[];
  assert.equal(reports.length,1);
  assert.equal(reports[0].messages.length,2);
  assert.ok(!JSON.stringify(reports).includes("example.invalid"));
  assert.ok(!JSON.stringify(reports).includes("private-phone"));
  for(let i=0;i<55;i++) await client.query(`INSERT INTO member_messages(conversation_id,sender_id,body,client_nonce)
    VALUES($1,'bob',$2,$2)`,[id,`history-${i}`]);
  const thread=await (await request(`/conversations/${id}`)).json() as {messages:{id:number}[];hasMore:boolean};
  assert.equal(thread.messages.length,50);assert.equal(thread.hasMore,true);
  const older=await (await request(`/conversations/${id}/history`,"alice",{before:thread.messages[0].id})).json() as {messages:{id:number}[];hasMore:boolean};
  assert.equal(older.messages.length,7);assert.equal(older.hasMore,false);
  assert.equal(older.messages[0].id,first.id);
  assert.equal((await request(`/conversations/${id}/messages`,"bob",{body:"too fast",clientNonce:"rate"})).status,429);
});
