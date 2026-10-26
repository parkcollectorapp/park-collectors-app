import assert from "node:assert/strict";
import { once } from "node:events";
import { after, mock, test } from "node:test";
import express, { type Request } from "express";
import * as actualDb from "@workspace/db";

let profile = {id:"fixture",email:"fixture@example.invalid",name:"Fixture",phone:"test-phone",
  foundingMember:false,memberNumber:51,groupConfirmed:true,stripeCustomerId:"cus_fixture"};
let stripeStatus: string | null = null;
let configured = false;
let session = {id:"cs_test_fixture",customer:"cus_fixture",client_reference_id:"fixture",
  metadata:{collectorProfileId:"fixture"},mode:"subscription",status:"complete",payment_status:"paid",subscription:"sub_fixture"};
let syncCount=0;
mock.module("@workspace/db",{namedExports:{
  ...actualDb,
  db:{select:()=>({from:()=>({where:async()=>[profile]})})},
  pool:{query:async(sql:string)=>({rows:sql.includes("count(*)")?[{count:50,last:50}]:
    stripeStatus?[{status:stripeStatus}]:[]})},
}});
mock.module(new URL("../lib/collectorAccess.ts",import.meta.url).href,{namedExports:{
  currentUserId:(req:Request)=>req.get("x-test-user")??null,
  isAdminEmail:(email:string)=>email==="owner@example.invalid",
}});
mock.module(new URL("../stripeClient.ts",import.meta.url).href,{namedExports:{
  stripeReady:()=>configured,
  getStripeClient:()=>({
    checkout:{sessions:{retrieve:async()=>session}},
  }),
  getStripeSync:()=>({syncSingleEntity:async(id:string)=>{assert.equal(id,"sub_fixture");syncCount++;stripeStatus="active";}}),
}});
const {membershipAccess} = await import("../lib/membershipAccess");
const {default:routes} = await import("./membership");
const app=express();
app.use(express.json());
app.use("/api",membershipAccess,routes);
app.get("/api/collectors/buckets",(_req,res)=>res.json([{id:"preserved"}]));
const server=app.listen(0);
await once(server,"listening");
const base=`http://127.0.0.1:${(server.address() as {port:number}).port}`;
const request=(path:string,body?:unknown,auth=true)=>fetch(`${base}/api${path}`,{
  method:body===undefined?"GET":"POST",
  headers:{"Content-Type":"application/json",...(auth?{"x-test-user":"fixture"}:{})},
  ...(body===undefined?{}:{body:JSON.stringify(body)}),
});
after(async()=>{await new Promise<void>(resolve=>server.close(()=>resolve()));await actualDb.pool.end();});
test("server gate enforces founding/pending/active/paused, preserving existing collection content",async()=>{
  assert.equal((await request("/collectors/buckets",undefined,false)).status,401);
  let response=await request("/collectors/buckets");
  assert.equal(response.status,402);
  assert.equal(((await response.json()) as {membership:{state:string}}).membership.state,"pending_subscription");
  profile.foundingMember=true;profile.memberNumber=50;
  response=await request("/collectors/buckets");
  assert.equal(response.status,200);assert.deepEqual(await response.json(),[{id:"preserved"}]);
  profile.foundingMember=false;profile.memberNumber=51;configured=true;stripeStatus="active";
  assert.equal((await request("/collectors/buckets")).status,200);
  for(const status of ["past_due","unpaid","canceled","paused"]) {
    stripeStatus=status;
    assert.equal((await request("/collectors/buckets")).status,402);
  }
  stripeStatus="active";
  response=await request("/collectors/buckets");
  assert.deepEqual(await response.json(),[{id:"preserved"}],"resubscription restores access to retained content");
  configured=false;stripeStatus=null;
});
test("owner bypass is independent of founding/payment status",async()=>{
  profile.email="owner@example.invalid";
  assert.equal((await request("/collectors/buckets")).status,200);
  profile.email="fixture@example.invalid";
});
test("missing Stripe configuration yields an honest unavailable state, not broken Checkout",async()=>{
  const me=await(await request("/membership/me")).json() as {checkoutAvailable:boolean;hasAccess:boolean};
  assert.equal(me.checkoutAvailable,false);assert.equal(me.hasAccess,false);
  assert.equal((await request("/membership/checkout",{})).status,503);
});
test("success return is verified server-side; wrong-member and unpaid sessions never activate",async()=>{
  configured=true;stripeStatus=null;syncCount=0;
  session.client_reference_id="somebody-else";
  assert.equal((await request("/membership/verify",{sessionId:session.id})).status,403);
  assert.equal(syncCount,0);
  session.client_reference_id="fixture";session.payment_status="unpaid";
  assert.equal((await request("/membership/verify",{sessionId:session.id})).status,409);
  assert.equal(syncCount,0);
  session.payment_status="paid";
  const response=await request("/membership/verify",{sessionId:session.id});
  assert.equal(response.status,200);
  assert.equal(((await response.json()) as {state:string}).state,"active");
  assert.equal(syncCount,1);
});
