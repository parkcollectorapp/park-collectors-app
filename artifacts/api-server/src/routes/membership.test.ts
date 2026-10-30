import assert from "node:assert/strict";
import { once } from "node:events";
import { after, mock, test } from "node:test";
import express, { type Request } from "express";
import * as actualDb from "@workspace/db";
import type Stripe from "stripe";

let profile = {id:"fixture",email:"fixture@example.invalid",name:"Fixture",phone:"test-phone",
  freeAccessUntil:null as Date | null,memberNumber:51,groupConfirmed:true,stripeCustomerId:"cus_fixture"};
let stripeStatus: string | null = null;
let configured = false;
const originalPriceId=process.env.STRIPE_PRICE_ID;
const originalAnnualPriceId=process.env.STRIPE_ANNUAL_PRICE_ID;
const originalThreeYearPriceId=process.env.STRIPE_THREE_YEAR_PRICE_ID;
process.env.STRIPE_PRICE_ID="price_fixture";
process.env.STRIPE_ANNUAL_PRICE_ID="price_annual_fixture";
process.env.STRIPE_THREE_YEAR_PRICE_ID="price_3yr_fixture";
let session = {id:"cs_test_fixture",customer:"cus_fixture",client_reference_id:"fixture",
  metadata:{collectorProfileId:"fixture",membershipPlan:"monthly"},mode:"subscription",status:"complete",payment_status:"paid",subscription:"sub_fixture"};
let syncCount=0;
let createdCheckout: Stripe.Checkout.SessionCreateParams | undefined;
let openCheckouts: {id:string;url:string;metadata:Record<string,string>}[] = [];
const expiredCheckouts: string[] = [];
mock.module("@workspace/db",{namedExports:{
  ...actualDb,
  db:{select:()=>({from:()=>({where:async()=>[profile]})})},
  pool:{query:async(sql:string)=>({rows:sql.includes("count(*)")?[{count:50,last:50}]:
    stripeStatus?[{status:stripeStatus}]:[]}),
    connect:async()=>({
      query:async(sql:string)=>({rows:sql.includes("SELECT stripe_customer_id")?[{stripe_customer_id:"cus_fixture"}]:[]}),
      release:()=>{},
    }),
  },
}});
mock.module(new URL("../lib/collectorAccess.ts",import.meta.url).href,{namedExports:{
  currentUserId:(req:Request)=>req.get("x-test-user")??null,
  isAdminEmail:(email:string)=>email==="owner@example.invalid",
}});
mock.module(new URL("../stripeClient.ts",import.meta.url).href,{namedExports:{
  stripeReady:()=>configured,
  membershipPlanReady:(plan:string)=>configured && (plan==="monthly" || !!process.env.STRIPE_ANNUAL_PRICE_ID),
  getStripeClient:()=>({
    prices:{retrieve:async(id:string)=>id==="price_fixture"
      ? ({id,active:true,unit_amount:499,currency:"usd",type:"recurring",recurring:{interval:"month",interval_count:1}})
      : ({id,active:true,unit_amount:id==="price_annual_fixture"?4999:12600,currency:"usd",type:"one_time",recurring:null})},
    subscriptions:{list:async()=>({data:[]})},
    checkout:{sessions:{
      retrieve:async()=>session,
      list:async()=>({data:openCheckouts}),
      expire:async(id:string)=>{expiredCheckouts.push(id);return {id,status:"expired"};},
      create:async(params:Stripe.Checkout.SessionCreateParams)=>{
        createdCheckout=params;
        return {url:"https://checkout.stripe.com/c/pay/cs_test_fixture"};
      },
    }},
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
after(async()=>{
  await new Promise<void>(resolve=>server.close(()=>resolve()));await actualDb.pool.end();
  if(originalPriceId===undefined)delete process.env.STRIPE_PRICE_ID;else process.env.STRIPE_PRICE_ID=originalPriceId;
  if(originalAnnualPriceId===undefined)delete process.env.STRIPE_ANNUAL_PRICE_ID;else process.env.STRIPE_ANNUAL_PRICE_ID=originalAnnualPriceId;
  if(originalThreeYearPriceId===undefined)delete process.env.STRIPE_THREE_YEAR_PRICE_ID;else process.env.STRIPE_THREE_YEAR_PRICE_ID=originalThreeYearPriceId;
});
test("server gate enforces free-year expiry/pending/active/paused and preserves collection content",async()=>{
  assert.equal((await request("/collectors/buckets",undefined,false)).status,401);
  let response=await request("/collectors/buckets");
  assert.equal(response.status,402);
  assert.equal(((await response.json()) as {membership:{state:string}}).membership.state,"pending_subscription");
  profile.freeAccessUntil=new Date(Date.now()+86400000);profile.memberNumber=50;
  response=await request("/collectors/buckets");
  assert.equal(response.status,200);assert.deepEqual(await response.json(),[{id:"preserved"}]);
  profile.freeAccessUntil=new Date(Date.now()-1);
  assert.equal((await request("/collectors/buckets")).status,402,"expired free-year access is blocked server-side");
  profile.freeAccessUntil=null;profile.memberNumber=51;configured=true;stripeStatus="active";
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
test("owner bypass is independent of free-year/payment status",async()=>{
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

test("monthly Checkout requires a card and includes a 10-day free-trial subscription",async()=>{
  configured=true; stripeStatus=null;
  const domain=process.env.REPLIT_DEV_DOMAIN ?? process.env.REPLIT_DOMAINS?.split(",")[0];
  assert.ok(domain,"test requires an existing configured development origin");
  const response=await fetch(`${base}/api/membership/checkout`,{
    method:"POST",headers:{"Content-Type":"application/json","x-test-user":"fixture",origin:`https://${domain}`},
    body:"{}",
  });
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{url:"https://checkout.stripe.com/c/pay/cs_test_fixture"});
  assert.ok(createdCheckout);
  assert.equal(createdCheckout.ui_mode,"hosted_page");
  assert.equal(createdCheckout.mode,"subscription");
  assert.deepEqual(createdCheckout.line_items,[{price:"price_fixture",quantity:1}]);
  assert.equal(createdCheckout.payment_method_collection,"always");
  assert.equal(createdCheckout.subscription_data?.trial_period_days,10);
  assert.equal("allowed_payment_method_types" in createdCheckout,false);
  assert.equal("payment_method_types" in createdCheckout,false);
  assert.deepEqual(createdCheckout.excluded_payment_method_types,[
    "affirm","afterpay_clearpay","alma","billie","klarna","scalapay","sequra","sunbit","zip",
  ]);
  assert.equal(createdCheckout.metadata?.paymentMethodPolicy,"membership-wallets-only");
  assert.equal(createdCheckout.metadata?.membershipPlan,"monthly");
  configured=false;
});

test("membership retires legacy BNPL-capable sessions and reuses only wallet-policy sessions",async()=>{
  configured=true;stripeStatus=null;createdCheckout=undefined;
  const origin=`https://${process.env.REPLIT_DEV_DOMAIN ?? process.env.REPLIT_DOMAINS?.split(",")[0]}`;
  const checkout=()=>fetch(`${base}/api/membership/checkout`,{
    method:"POST",headers:{"Content-Type":"application/json","x-test-user":"fixture",origin},body:"{}",
  });
  openCheckouts=[
    {id:"cs_legacy",url:"https://checkout.stripe.com/legacy",metadata:{collectorProfileId:"fixture"}},
    {id:"cs_other",url:"https://checkout.stripe.com/other",metadata:{collectorProfileId:"other"}},
  ];
  assert.equal((await checkout()).status,200);
  assert.deepEqual(expiredCheckouts,["cs_legacy"]);
  assert.ok(createdCheckout,"a fresh session uses the BNPL exclusions");
  createdCheckout=undefined;
  openCheckouts=[{id:"cs_wallets",url:"https://checkout.stripe.com/wallets",metadata:{
    collectorProfileId:"fixture",membershipPlan:"monthly",membershipCheckoutPolicy:"monthly-trial-upfront-v1",
    paymentMethodPolicy:"membership-wallets-only",
  }}];
  const reused=await checkout();
  assert.equal(reused.status,200);
  assert.deepEqual(await reused.json(),{url:"https://checkout.stripe.com/wallets"});
  assert.equal(createdCheckout,undefined,"no duplicate session is created");
  assert.deepEqual(expiredCheckouts,["cs_legacy"],"no other member or current-policy session was expired");
  openCheckouts=[];configured=false;
});

test("upfront membership Checkout uses one-time prices and grants no subscription trial",async()=>{
  configured=true;
  const origin=`https://${process.env.REPLIT_DEV_DOMAIN ?? process.env.REPLIT_DOMAINS?.split(",")[0]}`;
  for(const [plan,priceId] of [["annual","price_annual_fixture"],["three_year","price_3yr_fixture"]] as const) {
    createdCheckout=undefined;openCheckouts=[];
    const response=await fetch(`${base}/api/membership/checkout`,{
      method:"POST",headers:{"Content-Type":"application/json","x-test-user":"fixture",origin},
      body:JSON.stringify({plan}),
    });
    assert.equal(response.status,200);
    const captured=createdCheckout as Stripe.Checkout.SessionCreateParams | undefined;
    assert.ok(captured);
    assert.equal(captured.mode,"payment");
    assert.deepEqual(captured.line_items,[{price:priceId,quantity:1}]);
    assert.equal(captured.subscription_data,undefined);
    assert.equal(captured.payment_intent_data?.metadata?.membershipPlan,plan);
  }
  configured=false;
});
