import assert from "node:assert/strict";
import { after, test } from "node:test";
import type Stripe from "stripe";
import { randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import { recordReferral, referralDashboard, referralEmailHash, qualifyingInvoice, qualifyReferral, deliverReferralCredits } from "./referrals";

after(() => pool.end());
const invoice = (id="in_one", changes={}) => ({
  id, status:"paid",currency:"usd",amount_paid:499,customer:"cus_referred",
  created:Math.floor(Date.now()/1000),billing_reason:"subscription_create",
  lines:{data:[{quantity:1,pricing:{price_details:{price:"price_fixture"}}}]}, ...changes,
}) as unknown as Stripe.Invoice;

test("only a real, paid monthly membership invoice earns a month", () => {
  assert(qualifyingInvoice(invoice(),"price_fixture"));
  assert(qualifyingInvoice(invoice("discounted",{amount_paid:200}),"price_fixture"),"a discounted first payment still counts");
  for (const change of [{amount_paid:0},{status:"open"},{currency:"eur"},
    {paid_out_of_band:true},{billing_reason:"manual"},{lines:{data:[{price:{id:"price_other"}}]}}]) {
    assert.equal(qualifyingInvoice(invoice("bad",change),"price_fixture"),false);
  }
  assert.equal(referralEmailHash("A.B+new@googlemail.com"),referralEmailHash("ab@gmail.com"));
});

test("isolated referral attribution, paid qualification, stacking, lost-response recovery and private totals", async () => {
  const before = (await pool.query("SELECT count(*)::int n FROM collector_profiles")).rows[0].n;
  const client = await pool.connect();
  const history: any[] = [];
  let creates=0, loseResponse=false, fail=false;
  let current=invoice();
  const stripe = {
    invoices:{retrieve:async()=>current},
    customers:{
      listBalanceTransactions:()=>({async *[Symbol.asyncIterator]() { yield* history; }}),
      createBalanceTransaction:async (_id:string,params:any,opts:any) => {
        assert.equal(params.amount,-499);
        assert.equal(params.currency,"usd");
        assert(opts.idempotencyKey.startsWith("collector-referral-v1:"));
        if (fail) throw new Error("Simulated provider error — no successful credit");
        creates++;
        const credit = {id:`cbt_${creates}`,...params};
        history.push(credit);
        if (loseResponse) {loseResponse=false;throw new Error("Simulated lost response");}
        return credit;
      },
    },
  } as unknown as Stripe;
  try {
    for (const table of ["collector_profiles","referral_codes","member_referrals"]) {
      await client.query(`CREATE TEMP TABLE ${table}(LIKE public.${table} INCLUDING ALL)`);
    }
    await client.query("SET search_path TO pg_temp");
    for (const [id,type,email,customer] of [
      ["referrer","Collector","ab@gmail.com","cus_owner"],
      ["other","Collector","other@example.com","cus_other"],
      ["referred","Collector","new@example.com","cus_referred"],
      ["two","Collector","two@example.com","cus_two"],
      ["three","Collector","three@example.com","cus_three"],
      ["admirer","Admirer","admirer@example.com",null],
      ["banked","Collector","banked@example.com",null],
    ]) await client.query(`INSERT INTO collector_profiles(id,name,phone,email,member_type,group_confirmed,stripe_customer_id)
      VALUES($1,$1,'5550100',$2,$3,true,$4)`, [id,email,type,customer]);
    const dashboard = await referralDashboard(client,"referrer");
    assert(dashboard?.eligible && /^[a-f0-9]{24}$/.test(dashboard.code));
    const code=dashboard!.code;
    assert.equal((await referralDashboard(client,"referrer"))!.code,code,"stable link");
    assert.equal((await referralDashboard(client,"admirer"))!.eligible,false);
    await assert.rejects(recordReferral(client,"referrer","ab@gmail.com",code),/belongs to you/);
    await assert.rejects(recordReferral(client,"alias","A.B+another@gmail.com",code),/belongs to you/);
    await assert.rejects(recordReferral(client,"referred","new@example.com","bad"),/invalid/);
    await recordReferral(client,"referred","new@example.com",code);
    await recordReferral(client,"referred","new@example.com",code);
    const otherCode=(await referralDashboard(client,"other"))!.code;
    await recordReferral(client,"recreated","new@example.com",otherCode);
    assert.equal((await client.query("SELECT count(*)::int n FROM member_referrals")).rows[0].n,1,"one attribution per account/email");
    assert.equal((await referralDashboard(client,"other"))!.totalReferrals,0,"no cross-member leak");
    assert.equal((await referralDashboard(client,"referrer"))!.earnedMonths,0,"sign-up earns nothing yet");

    await client.query("UPDATE member_referrals SET created_at=now()-interval '2 minutes'");
    current=invoice("zero",{amount_paid:0});
    assert.equal(await qualifyReferral(client,stripe,"zero","price_fixture"),false);
    current=invoice();
    assert(await qualifyReferral(client,stripe,"in_one","price_fixture"));
    current=invoice("renewal",{billing_reason:"subscription_cycle"});
    assert.equal(await qualifyReferral(client,stripe,"renewal","price_fixture"),false,"renewals never earn twice");
    await deliverReferralCredits(client,stripe,"referrer");
    await deliverReferralCredits(client,stripe,"referrer");
    assert.equal(creates,1);
    assert.equal((await referralDashboard(client,"referrer"))!.creditedMonths,1);

    await recordReferral(client,"two","two@example.com",code);
    await client.query("UPDATE member_referrals SET created_at=now()-interval '2 minutes' WHERE referred_id='two'");
    current=invoice("in_two",{customer:"cus_two"});
    await qualifyReferral(client,stripe,"in_two","price_fixture");
    loseResponse=true;
    await assert.rejects(deliverReferralCredits(client,stripe,"referrer"),/lost response/);
    assert.equal((await referralDashboard(client,"referrer"))!.pendingCreditMonths,1);
    await deliverReferralCredits(client,stripe,"referrer");
    assert.equal(creates,2,"recover immutable Stripe ledger without a duplicate adjustment");
    assert.equal((await referralDashboard(client,"referrer"))!.creditedMonths,2);
    assert.equal(history.reduce((n,t)=>n+t.amount,0),-998,"two months stack");

    const bankedCode=(await referralDashboard(client,"banked"))!.code;
    await recordReferral(client,"three","three@example.com",bankedCode);
    await client.query("UPDATE member_referrals SET created_at=now()-interval '2 minutes' WHERE referred_id='three'");
    current=invoice("in_three",{customer:"cus_three"});
    await qualifyReferral(client,stripe,"in_three","price_fixture");
    await deliverReferralCredits(client,stripe,"banked");
    assert.equal(creates,2,"no Stripe customer: leave the month banked");
    assert.equal((await referralDashboard(client,"banked"))!.pendingCreditMonths,1);
    await client.query("UPDATE collector_profiles SET stripe_customer_id='cus_bank' WHERE id='banked'");
    fail=true;
    await assert.rejects(deliverReferralCredits(client,stripe,"banked"),/provider error/);
    assert.equal((await referralDashboard(client,"banked"))!.creditedMonths,0);
    fail=false;
    await deliverReferralCredits(client,stripe,"banked");
    assert.equal((await referralDashboard(client,"banked"))!.creditedMonths,1);
    assert.equal((await client.query("SELECT count(*)::int n FROM collector_profiles")).rows[0].n,7);
  } finally {
    await client.query("ROLLBACK");
    for (const table of ["member_referrals","referral_codes","collector_profiles"]) await client.query(`DROP TABLE IF EXISTS pg_temp.${table}`);
    await client.query("RESET search_path");
    client.release();
  }
  assert.equal((await pool.query("SELECT count(*)::int n FROM collector_profiles")).rows[0].n,before,"real members and spots untouched");
});

test("concurrent deliveries on independent database connections award a referral once", async () => {
  const a=await pool.connect(), b=await pool.connect();
  const schema=`referral_test_${randomUUID().replaceAll("-","")}`;
  let creates=0;
  const history:any[]=[];
  const stripe={customers:{
    listBalanceTransactions:()=>({async *[Symbol.asyncIterator](){yield*history;}}),
    createBalanceTransaction:async (_id:string,p:any)=>{
      await new Promise(resolve=>setTimeout(resolve,80));
      const credit={id:`cbt_${++creates}`,...p}; history.push(credit); return credit;
    },
  }} as unknown as Stripe;
  try {
    await a.query(`CREATE SCHEMA ${schema}`);
    await a.query(`SET search_path TO ${schema}`);
    await b.query(`SET search_path TO ${schema}`);
    for (const table of ["collector_profiles","member_referrals"]) {
      await a.query(`CREATE TABLE ${schema}.${table}(LIKE public.${table} INCLUDING ALL)`);
    }
    await a.query(`INSERT INTO collector_profiles(id,name,phone,email,stripe_customer_id)
      VALUES('owner','Fixture','5550100','fixture@example.com','cus_fixture')`);
    await a.query(`INSERT INTO member_referrals(referred_id,referrer_id,email_hash,qualified_at,invoice_id)
      VALUES('friend','owner','fixture_hash',now(),'in_fixture')`);
    await Promise.all([deliverReferralCredits(a,stripe,"owner"),deliverReferralCredits(b,stripe,"owner")]);
    assert.equal(creates,1);
    assert.equal((await a.query("SELECT credit_id FROM member_referrals")).rows[0].credit_id,"cbt_1");
  } finally {
    await a.query("ROLLBACK"); await b.query("ROLLBACK");
    await a.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await a.query("RESET search_path"); await b.query("RESET search_path");
    a.release();b.release();
  }
});
