import assert from 'node:assert/strict';
import { RELEASE_REQUEST_RECOVERY_QUERY } from './releaseRequestWorker';
import { test, after, before } from 'node:test';
import { randomUUID } from 'node:crypto';
import type Stripe from 'stripe';
import { pool, type PoolClient } from '@workspace/db';
import { SaveReleaseRequestOfferBody, type ReleaseRequestCheckoutInput } from '@workspace/api-zod';
import { ReleaseRequests } from './releaseRequests';
import { releaseRequestRows, offerResponse } from '../routes/releaseRequests';
import { referenceCatalogItems, isReferenceNewRelease } from '@workspace/api-zod/reference-catalog';
import { notificationStillRelevant } from './memberNotifications';
import { processReleaseRequestEmails } from './releaseRequestWorker';
import { calculateShipping } from './marketplaceShipping';
import { preorderShippingListing } from './releaseRequests';
import { FIGMENT_HOLIDAY_PREORDER } from '@workspace/api-zod/marketplace-policy';
import { seedFigmentHolidayRelease } from './figmentHolidayRelease';
import { seedChristmasTruckRequest } from './christmasTruckRequest';
import { seedSantaMickeySipperRequest } from './santaMickeySipperRequest';
import { seedMickeyTrainRequest } from './mickeyTrainRequest';
import { seedToyStoryGingerbreadRequest } from './toyStoryGingerbreadRequest';
import { CHRISTMAS_TRUCK_REQUEST, MICKEY_TRAIN_REQUEST, SANTA_MICKEY_SIPPER_REQUEST, TOY_STORY_GINGERBREAD_REQUEST, releaseShippingNotBefore } from '@workspace/api-zod/marketplace-policy';
import { notificationPayload } from './notificationPresentation';

// A private, empty test schema is shared by two real PostgreSQL connections so
// race tests exercise real locks. Never create public member/order fixtures.
const schema=`release_request_test_${randomUUID().replaceAll('-','')}`;
let a:PoolClient,b:PoolClient;
before(async()=>{
  a=await pool.connect();b=await pool.connect();
  await a.query(`CREATE SCHEMA ${schema}`);
  for(const table of ['release_request_offers','release_requests','marketplace_orders','collector_profiles',
    'seller_payout_accounts','member_notification_events','marketplace_email_deliveries','buckets','release_alert_deliveries'])
    await a.query(`CREATE TABLE ${schema}.${table} (LIKE public.${table} INCLUDING ALL)`);
  await a.query(`SET search_path TO ${schema},public`);await b.query(`SET search_path TO ${schema},public`);
  for(const [id,type,confirmed] of [['buyer','Collector',true],['other-buyer','Collector',true],
    ['shopper-a','Disney Shopper',true],['shopper-b','Disney Shopper',true],['incomplete','Disney Shopper',false]]){
    await a.query(`INSERT INTO collector_profiles(id,name,email,phone,member_type,group_confirmed)
      VALUES($1,$1,$2,'test',$3,$4)`,[id,`${id}@example.com`,type,confirmed]);
  }
  for(const id of ['shopper-a','shopper-b']) await a.query(
    'INSERT INTO seller_payout_accounts(member_id,stripe_account_id) VALUES($1,$2)',[id,`acct_${id}`]);
});
after(async()=>{
  if(a){
    await a.query('ROLLBACK');await b?.query('ROLLBACK');
    await a.query('SET search_path TO public');await b?.query('SET search_path TO public');
    // schema name consists exclusively of the hardcoded prefix and UUID hex.
    await a.query(`DROP SCHEMA ${schema} CASCADE`);
    a.release();b?.release();
  }
  await pool.end();
});

function provider(){
  const prefix=randomUUID();
  const sessions=new Map<string,any>(), prices=new Map<string,number>(),charges=new Map<string,any>();
  const checkoutKeys=new Map<string,any>(),refunds:any[]=[];
  let checkoutWrites=0,refundWrites=0,loseCheckout=false,loseRefund=false;
  const api={
    getApiField:()=> 'sk_test_fixture',
    products:{create:async()=>({id:'prod_fixture'})},
    prices:{create:async(input:any)=>{const id=`price_${prices.size}`;prices.set(id,input.unit_amount);return{id};}},
    checkout:{sessions:{
      create:async(input:any,options:any)=>{
        if(checkoutKeys.has(options.idempotencyKey)) return checkoutKeys.get(options.idempotencyKey);
        checkoutWrites++;
        const session={id:`cs_${prefix}_${sessions.size}`,url:'https://checkout.stripe.com/test-fixture',status:'open',payment_status:'unpaid',
          metadata:input.metadata,client_reference_id:input.client_reference_id,currency:'usd',
          custom_text:input.custom_text,
          amount_total:prices.get(input.line_items[0].price),payment_intent:`pi_${prefix}_${sessions.size}`};
        sessions.set(session.id,session);checkoutKeys.set(options.idempotencyKey,session);
        if(loseCheckout){loseCheckout=false;throw new Error('Simulated lost checkout response');}
        return session;
      },
      retrieve:async(id:string)=>sessions.get(id),
    }},
    paymentIntents:{retrieve:async(id:string)=>{
      const s=[...sessions.values()].find(s=>s.payment_intent===id);
      return{status:s.payment_status==='paid'?'succeeded':'processing',currency:'usd',amount_received:s.amount_total,
        metadata:s.metadata,latest_charge:`ch_${id}`};
    }},
    charges:{retrieve:async(id:string)=>charges.get(id)},
    v2:{core:{accounts:{retrieve:async()=>({configuration:{recipient:{capabilities:{stripe_balance:{
      stripe_transfers:{status:'active'},payouts:{status:'active'},
    }}}}})}}},
    refunds:{
      list:async({charge}:any)=>({data:refunds.filter(r=>r.charge===charge)}),
      create:async(input:any)=>{
        refundWrites++;const r={id:`re_${prefix}_${refunds.length}`,charge:input.charge,amount:input.amount,status:'succeeded'};
        refunds.push(r);const c=charges.get(input.charge);c.refunded=true;c.amount_refunded=input.amount;
        if(loseRefund){loseRefund=false;throw new Error('Simulated lost refund response');}
        return r;
      },
    },
  };
  return{api:api as unknown as Stripe,sessions,charges,
    loseCheckout:()=>{loseCheckout=true;},loseRefund:()=>{loseRefund=true;},
    count:()=>({checkoutWrites,refundWrites}),
    pay:(sessionId:string)=>{
      const s=sessions.get(sessionId);s.status='complete';s.payment_status='paid';
      const id=`ch_${s.payment_intent}`;
      charges.set(id,{id,paid:true,amount:s.amount_total,currency:'usd',created:Math.floor(Date.now()/1000),
        refunded:false,amount_refunded:0,disputed:false});
    },
  };
}
async function fixtureQuote(offer:Parameters<typeof preorderShippingListing>[0],buyer='buyer',postalCode='32801'){
  return calculateShipping(preorderShippingListing(offer),buyer,postalCode,'US',{
    apiKey:'test_fixture',
    fetch:async()=>new Response(JSON.stringify({rates:[{rate:'10.00',currency:'USD',carrier:'USPS',service:'GroundAdvantage',mode:'test'}]}),{status:200}),
  });
}

test('owner pricing rejects fixed shipping and every release category requires its own signed rate',async()=>{
  const month=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()).slice(0,7)+'-01';
  for(const category of ['bucket','sippers','pins','loungefly','medallions','ears','ice-cream-buckets'] as const){
    const itemId=category==='bucket'?'369':referenceCatalogItems.find(item=>item.category===category&&isReferenceNewRelease(item,month))!.id;
    const base={category,itemId,itemCents:5500,active:true};
    assert.equal(SaveReleaseRequestOfferBody.safeParse({...base,shippingCents:1000}).success,false);
    assert.equal(SaveReleaseRequestOfferBody.parse(base).shippingCents,0);
    const p=provider(),service=new ReleaseRequests(a,p.api);
    const offer=await service.saveOffer({...base,shippingCents:0});
    assert.equal(offer.shipping_cents,0);
    assert.equal(offerResponse({...offer,shipping_cents:9999}).shippingCents,0,'old fixed amounts never appear in current owner offers');
    await a.query('UPDATE release_request_offers SET shipping_cents=9999 WHERE id=$1',[offer.id]);
    const input:ReleaseRequestCheckoutInput={requestId:randomUUID(),offerId:offer.id,offerVersion:offer.version,
      address:{name:'Fixture Buyer',line1:'1 Test Way',city:'Orlando',state:'FL',postalCode:'32801',country:'US'}};
    await assert.rejects(service.checkout('buyer','buyer@example.com',input,'https://app.example'),/Calculate shipping/);
    const quote=await fixtureQuote(offer);
    await service.checkout('buyer','buyer@example.com',{...input,quoteToken:quote.quoteToken},'https://app.example');
    const {rows:[row]}=await a.query('SELECT * FROM release_requests WHERE id=$1',[input.requestId]);
    assert.equal(row.shipping_cents,1000);assert.equal(row.gross_cents,6500);
    assert.equal(p.sessions.get(row.checkout_session_id).amount_total,6500,category);
    await a.query('DELETE FROM release_requests WHERE id=$1',[row.id]);
    await a.query('DELETE FROM release_request_offers WHERE id=$1',[offer.id]);
  }
});
async function fixture(p=provider()){
  const service=new ReleaseRequests(a,p.api);
  const offer=await service.saveOffer({category:'loungefly',itemId:'2026-loungefly-jollywood-gertie',itemCents:9000,shippingCents:1000,active:true});
  const quote=await fixtureQuote(offer);
  const input:ReleaseRequestCheckoutInput={requestId:randomUUID(),offerId:offer.id,offerVersion:offer.version,quoteToken:quote.quoteToken,
    address:{name:'Test Buyer',line1:'1 Test Way',city:'Orlando',state:'FL',postalCode:'32801',country:'US'}};
  await service.checkout('buyer','buyer@example.com',input,'https://app.example');
  const {rows:[row]}=await a.query('SELECT * FROM release_requests WHERE id=$1',[input.requestId]);
  return{p,service,input,row};
}

test('declining dismisses only that shopper, preserves the paid order and lets another shopper accept',async()=>{
  const f=await paid(),id=f.input.requestId;
  const event={id:`release-request:${id}:shopper-a`,member_id:'shopper-a',kind:'release_request',source_id:id,thread_id:null};
  assert.equal(await notificationStillRelevant(a,event),true);
  await f.service.decline(id,'shopper-a');
  await f.service.decline(id,'shopper-a');
  const {rows:[row]}=await a.query('SELECT state,declined_by,refund_id,order_id FROM release_requests WHERE id=$1',[id]);
  assert.equal(row.state,'open');
  assert.deepEqual(row.declined_by,['shopper-a']);
  assert.equal(row.refund_id,null);assert.equal(row.order_id,null);
  assert.equal(await notificationStillRelevant(a,event),false);
  assert.equal((await releaseRequestRows(a,{id:'shopper-a',admin:false,shopper:true},id)).length,0);
  assert.equal((await releaseRequestRows(a,{id:'shopper-b',admin:false,shopper:true},id)).length,1);
  const [ownerView]=await releaseRequestRows(a,{id:'shopper-a',admin:true,shopper:true},id);
  assert.equal(ownerView.declined,true);
  assert.equal('declined_by' in ownerView,false);
  assert.equal((await a.query('SELECT read_at FROM member_notification_events WHERE id=$1',[event.id])).rows[0].read_at instanceof Date,true);
  await assert.rejects(f.service.accept(id,'shopper-a'),/canceled|accepted/);
  await f.service.accept(id,'shopper-b');
  await assert.rejects(f.service.decline(id,'shopper-a'),/no longer/);
  assert.equal((await a.query('SELECT seller_id FROM marketplace_orders WHERE id=$1',[id])).rows[0].seller_id,'shopper-b');
});

test('unpaid, own, incomplete and non-shopper purchases cannot be declined',async()=>{
  const unpaid=await fixture();
  await assert.rejects(unpaid.service.decline(unpaid.input.requestId,'shopper-a'),/no longer/);
  const f=await paid();
  await assert.rejects(f.service.decline(f.input.requestId,'buyer'),/Only reseller/);
  await assert.rejects(f.service.decline(f.input.requestId,'incomplete'),/Only reseller/);
  await a.query("UPDATE collector_profiles SET member_type='Disney Shopper' WHERE id='buyer'");
  try { await assert.rejects(f.service.decline(f.input.requestId,'buyer'),/own purchase/); }
  finally { await a.query("UPDATE collector_profiles SET member_type='Collector' WHERE id='buyer'"); }
});

test('simultaneous decline and acceptance never creates two fulfillment orders or cancels payment',async()=>{
  const f=await paid(),id=f.input.requestId;
  const other=new ReleaseRequests(b,f.p.api);
  await Promise.allSettled([f.service.decline(id,'shopper-a'),other.accept(id,'shopper-b')]);
  const {rows:[row]}=await a.query('SELECT state,seller_id,refund_id FROM release_requests WHERE id=$1',[id]);
  assert.equal(row.state,'accepted');assert.equal(row.seller_id,'shopper-b');assert.equal(row.refund_id,null);
  assert.equal((await a.query('SELECT count(*)::int AS count FROM marketplace_orders WHERE id=$1',[id])).rows[0].count,1);
});
async function paid(){
  const f=await fixture();f.p.pay(f.row.checkout_session_id);await f.service.sync(f.input.requestId,'buyer');return f;
}
test('Mickey train seeds $75, upgrades known earlier prices once, requires calculated shipping and preserves later owner edits',async()=>{
  assert.equal((await seedMickeyTrainRequest(a)).created,true);
  const {rows:[offer]}=await a.query('SELECT * FROM release_request_offers WHERE id=$1',[MICKEY_TRAIN_REQUEST.offerId]);
  assert.equal(offer.item_cents,7500);assert.equal(offer.shipping_cents,0);assert.equal(offer.active,true);
  await a.query('UPDATE release_request_offers SET item_cents=6500,version=$2 WHERE id=$1',
    [offer.id,'c94e7b3e-09f8-44dc-a2c3-c5334a6b0367']);
  const migrated=await seedMickeyTrainRequest(a);
  assert.equal(migrated.created,false);assert.equal(migrated.updated,true);
  const {rows:[migratedOffer]}=await a.query('SELECT * FROM release_request_offers WHERE id=$1',[offer.id]);
  assert.equal(migratedOffer.item_cents,7500);assert.equal(migratedOffer.active,true);
  await a.query('UPDATE release_request_offers SET item_cents=5500,version=$2 WHERE id=$1',
    [offer.id,'1b07d6b5-1226-47a4-aa6f-eaa955490367']);
  const migratedLegacy=await seedMickeyTrainRequest(a);
  assert.equal(migratedLegacy.created,false);assert.equal(migratedLegacy.updated,true);
  const {rows:[legacyOffer]}=await a.query('SELECT * FROM release_request_offers WHERE id=$1',[offer.id]);
  assert.equal(legacyOffer.item_cents,7500);
  const p=provider(),service=new ReleaseRequests(a,p.api);
  const input:ReleaseRequestCheckoutInput={requestId:randomUUID(),offerId:offer.id,offerVersion:legacyOffer.version,
    address:{name:'Fixture Buyer',line1:'1 Test Way',city:'Orlando',state:'FL',postalCode:'32830',country:'US'}};
  await assert.rejects(service.checkout('buyer','buyer@example.com',input,'https://app.example'),/Calculate shipping/);
  const quote=await calculateShipping(preorderShippingListing(migratedOffer),'buyer','32830','US',{apiKey:''});
  await service.checkout('buyer','buyer@example.com',{...input,quoteToken:quote.quoteToken},'https://app.example');
  const {rows:[row]}=await a.query('SELECT * FROM release_requests WHERE id=$1',[input.requestId]);
  assert.equal(row.item_cents,7500);
  assert.equal(p.sessions.get(row.checkout_session_id).amount_total,7500+quote.shippingCents);
  assert.equal(releaseShippingNotBefore('bucket','367'),null);
  await a.query('UPDATE release_request_offers SET item_cents=6000,active=false WHERE id=$1',[offer.id]);
  assert.equal((await seedMickeyTrainRequest(a)).created,false);
  const {rows:[edited]}=await a.query('SELECT item_cents,active FROM release_request_offers WHERE id=$1',[offer.id]);
  assert.equal(edited.item_cents,6000);assert.equal(edited.active,false);
});

test('Toy Story Gingerbread House seeds at $70 and later owner edits remain in control',async()=>{
  assert.equal((await seedToyStoryGingerbreadRequest(a)).created,true);
  const {rows:[offer]}=await a.query('SELECT * FROM release_request_offers WHERE id=$1',[TOY_STORY_GINGERBREAD_REQUEST.offerId]);
  assert.equal(offer.item_cents,7000);assert.equal(offer.shipping_cents,0);assert.equal(offer.active,true);
  await a.query('UPDATE release_request_offers SET item_cents=7200,active=false WHERE id=$1',[offer.id]);
  assert.equal((await seedToyStoryGingerbreadRequest(a)).created,false);
  const {rows:[edited]}=await a.query('SELECT item_cents,active FROM release_request_offers WHERE id=$1',[offer.id]);
  assert.equal(edited.item_cents,7200);assert.equal(edited.active,false);
});

test('Christmas truck offer seeds $55 once and never overwrites later owner edits',async()=>{
  assert.equal((await seedChristmasTruckRequest(a)).created,true);
  const {rows:[offer]}=await a.query('SELECT * FROM release_request_offers WHERE item_id=$1',[CHRISTMAS_TRUCK_REQUEST.itemId]);
  assert.equal(offer.item_cents,5500); assert.equal(offer.shipping_cents,0); assert.equal(offer.active,true);
  await a.query('UPDATE release_request_offers SET active=false,item_cents=6000 WHERE id=$1',[offer.id]);
  assert.equal((await seedChristmasTruckRequest(a)).created,false);
  const {rows:[edited]}=await a.query('SELECT * FROM release_request_offers WHERE id=$1',[offer.id]);
  assert.equal(edited.active,false); assert.equal(edited.item_cents,6000);
  assert.equal((await a.query('SELECT count(*)::int n FROM release_alert_deliveries WHERE bucket_id=$1',[CHRISTMAS_TRUCK_REQUEST.itemId])).rows[0].n,0);
});

test('Santa Mickey Sipper offer seeds $39.99 once and preserves later owner edits',async()=>{
  assert.equal((await seedSantaMickeySipperRequest(a)).created,true);
  const {rows:[offer]}=await a.query('SELECT * FROM release_request_offers WHERE category=$1 AND item_id=$2',['sippers',SANTA_MICKEY_SIPPER_REQUEST.itemId]);
  assert.equal(offer.item_cents,3999); assert.equal(offer.shipping_cents,0); assert.equal(offer.active,true);
  await a.query('UPDATE release_request_offers SET item_cents=4500,active=false WHERE id=$1',[offer.id]);
  assert.equal((await seedSantaMickeySipperRequest(a)).created,false);
  const {rows:[edited]}=await a.query('SELECT * FROM release_request_offers WHERE id=$1',[offer.id]);
  assert.equal(edited.item_cents,4500); assert.equal(edited.active,false);
});

test('Christmas truck Buy now charges $55 plus signed shipping and uses acceptance, not Figment release day, for fulfillment',async()=>{
  const p=provider(),service=new ReleaseRequests(a,p.api);
  const offer=await service.saveOffer({category:'bucket',itemId:'310',itemCents:5500,shippingCents:9999,active:true});
  assert.equal(offer.shipping_cents,0);
  const input:ReleaseRequestCheckoutInput={requestId:randomUUID(),offerId:offer.id,offerVersion:offer.version,
    address:{name:'Fixture Buyer',line1:'1 Test Way',city:'Orlando',state:'FL',postalCode:'32830',country:'US'}};
  await assert.rejects(service.checkout('buyer','buyer@example.com',input,'https://app.example'),/Calculate shipping/);
  const quote=await calculateShipping(preorderShippingListing(offer),'buyer','32830','US',{apiKey:''});
  await service.checkout('buyer','buyer@example.com',{...input,quoteToken:quote.quoteToken},'https://app.example');
  const {rows:[row]}=await a.query('SELECT * FROM release_requests WHERE id=$1',[input.requestId]);
  assert.equal(p.sessions.get(row.checkout_session_id).amount_total,5500+quote.shippingCents);
  assert.equal(releaseShippingNotBefore('bucket','310'),null);
  p.pay(row.checkout_session_id); await service.sync(row.id,'buyer');
  await service.accept(row.id,'shopper-a');
  const {rows:[order]}=await a.query('SELECT * FROM marketplace_orders WHERE id=$1',[row.id]);
  assert.equal(order.gross_cents,5500+quote.shippingCents);
  const hours=(new Date(order.ship_by).getTime()-Date.now())/3_600_000;
  assert.ok(hours>119&&hours<=120,'already available truck ships within five days after acceptance');
  assert.equal(order.shipping_quote.shippingCents,quote.shippingCents);
});

test('Figment preorder requires signed shipping and charges $65 plus the buyer-specific rate without adding processing twice',async()=>{
  const p=provider(),service=new ReleaseRequests(a,p.api);
  const offer=await service.saveOffer({category:'bucket',itemId:FIGMENT_HOLIDAY_PREORDER.itemId,itemCents:FIGMENT_HOLIDAY_PREORDER.itemCents,shippingCents:9999,active:true});
  assert.equal(offer.shipping_cents,0,'no fixed shipping is added to calculated shipping');
  const input:ReleaseRequestCheckoutInput={requestId:randomUUID(),offerId:offer.id,offerVersion:offer.version,
    address:{name:'Fixture Buyer',line1:'1 Test Way',city:'Orlando',state:'FL',postalCode:'32830',country:'US'}};
  await assert.rejects(service.checkout('buyer','buyer@example.com',input,'https://app.example'),/Calculate shipping/);
  assert.equal(p.count().checkoutWrites,0);
  const quote=await calculateShipping(preorderShippingListing(offer),'buyer','32830','US',{apiKey:''});
  await assert.rejects(service.checkout('other-buyer','other@example.com',{...input,quoteToken:quote.quoteToken},'https://app.example'),/expired|changed/);
  await assert.rejects(service.checkout('buyer','buyer@example.com',{...input,quoteToken:quote.quoteToken+'x'},'https://app.example'),/expired|changed/);
  await assert.rejects(service.checkout('buyer','buyer@example.com',{...input,quoteToken:quote.quoteToken,address:{...input.address,postalCode:'90210'}},'https://app.example'),/ZIP/);
  await service.checkout('buyer','buyer@example.com',{...input,quoteToken:quote.quoteToken},'https://app.example');
  const {rows:[row]}=await a.query('SELECT * FROM release_requests WHERE id=$1',[input.requestId]);
   assert.equal(row.item_cents,6500);
  assert.equal(row.shipping_cents,quote.shippingCents);
   assert.equal(row.gross_cents,6500+quote.shippingCents);
  assert.equal(row.processing_fee_cents,Math.round(row.gross_cents*0.0299)+30);
  assert.equal(row.net_cents,row.gross_cents-500-row.processing_fee_cents);
  assert.equal(p.sessions.get(row.checkout_session_id).amount_total,row.gross_cents);
   assert.match(p.sessions.get(row.checkout_session_id).custom_text.submit.message,/Shopper ships within 5 days of acceptance/);
   assert.doesNotMatch(p.sessions.get(row.checkout_session_id).custom_text.submit.message,/Figment releases November 27/);
  await service.checkout('buyer','buyer@example.com',{...input,quoteToken:quote.quoteToken},'https://app.example');
  assert.equal(p.count().checkoutWrites,1,'retry reuses the exact checkout');
  await assert.rejects(service.checkout('buyer','buyer@example.com',{...input,quoteToken:quote.quoteToken,address:{...input.address,line1:'2 Different Way'}},'https://app.example'),/saved delivery address/);
  const far=await calculateShipping(preorderShippingListing(offer),'other-buyer','90210','US',{apiKey:''});
  const otherId=randomUUID();
  await service.checkout('other-buyer','other@example.com',{...input,requestId:otherId,quoteToken:far.quoteToken,address:{...input.address,city:'Beverly Hills',state:'CA',postalCode:'90210'}},'https://app.example');
  const {rows:[other]}=await a.query('SELECT * FROM release_requests WHERE id=$1',[otherId]);
   assert.equal(p.sessions.get(other.checkout_session_id).amount_total,6500+far.shippingCents,'other ZIP gets its own price, not a cached buyer total');
   await service.saveOffer({category:'bucket',itemId:FIGMENT_HOLIDAY_PREORDER.itemId,itemCents:7000,shippingCents:0,active:true});
   const {rows:[unchanged]}=await a.query('SELECT item_cents,gross_cents FROM release_requests WHERE id=$1',[row.id]);
   assert.equal(unchanged.item_cents,6500,'a later offer edit does not reprice a saved checkout snapshot');
  p.pay(row.checkout_session_id);await service.sync(row.id,'buyer');
  await service.accept(row.id,'shopper-a');
  const {rows:[order]}=await a.query('SELECT * FROM marketplace_orders WHERE id=$1',[row.id]);
  assert.equal(order.shipping_quote.shippingCents,quote.shippingCents);
  assert.ok(new Date(order.ship_by).getTime()>=new Date('2026-12-02T23:59:59-05:00').getTime(),'preorder cannot expire before release');
});

test('owner-approved Figment announcement queues once across concurrent starts, respects opt-outs and preserves owner edits',async()=>{
  await a.query("DELETE FROM release_request_offers WHERE category='bucket' AND item_id=$1",[FIGMENT_HOLIDAY_PREORDER.itemId]);
  await a.query("UPDATE collector_profiles SET release_emails=false WHERE id='other-buyer'");
  const result=await Promise.all([seedFigmentHolidayRelease(a,true),seedFigmentHolidayRelease(b,true)]);
  assert.equal(result.filter(r=>r.announced).length,1);
  const {rows:emails}=await a.query('SELECT * FROM release_alert_deliveries WHERE bucket_id=$1',[FIGMENT_HOLIDAY_PREORDER.itemId]);
  assert.ok(emails.length>0);
  assert.ok(emails.every(r=>r.member_id!=='other-buyer'&&r.member_id!=='incomplete'));
  assert.ok(emails.every(r=>r.new_design_confirmed_at&&r.confirmed_design_release_ids[0]===FIGMENT_HOLIDAY_PREORDER.itemId));
  const {rows:events}=await a.query("SELECT * FROM member_notification_events WHERE kind='release_announcement' AND source_id=$1",[FIGMENT_HOLIDAY_PREORDER.itemId]);
  assert.ok(events.some(r=>r.member_id==='other-buyer'),'email opt-outs still get an inbox alert');
  assert.ok(events.every(r=>r.email_status==='skipped'),'no duplicate email through inbox worker');
   assert.ok(notificationPayload(events[0],new Date('2026-11-26T12:00:00-05:00')).body.includes('Preorder for $65'));
   assert.ok(notificationPayload(events[0],new Date('2026-11-27T12:00:00-05:00')).body.includes('Buy now for $65'));
   await a.query("UPDATE release_request_offers SET item_cents=5500,version='8e613aed-6681-49a4-afb7-22460b6a7369' WHERE item_id=$1",[FIGMENT_HOLIDAY_PREORDER.itemId]);
   const correction=await seedFigmentHolidayRelease(a,false);
   assert.equal(correction.corrected,true);
   const {rows:[correctedOffer]}=await a.query('SELECT item_cents,version,active FROM release_request_offers WHERE item_id=$1',[FIGMENT_HOLIDAY_PREORDER.itemId]);
   assert.equal(correctedOffer.item_cents,6500);
   assert.equal(correctedOffer.version,FIGMENT_HOLIDAY_PREORDER.version);
   assert.equal(correctedOffer.active,true);
  await a.query('UPDATE release_request_offers SET item_cents=6000,active=false WHERE item_id=$1',[FIGMENT_HOLIDAY_PREORDER.itemId]);
  await seedFigmentHolidayRelease(a,true);
  const {rows:[offer]}=await a.query('SELECT * FROM release_request_offers WHERE item_id=$1',[FIGMENT_HOLIDAY_PREORDER.itemId]);
   assert.equal(offer.item_cents,6000);assert.equal(offer.active,false);
  assert.equal((await a.query('SELECT count(*)::int n FROM release_alert_deliveries WHERE bucket_id=$1',[FIGMENT_HOLIDAY_PREORDER.itemId])).rows[0].n,emails.length);
  await a.query("UPDATE collector_profiles SET release_emails=true WHERE id='other-buyer'");
});
test('unpaid redirects cannot fan out requests; only verified Stripe payment notifies every eligible shopper',async()=>{
  const f=await fixture();
  await f.service.sync(f.input.requestId,'buyer');
  assert.equal((await a.query('SELECT count(*)::int AS n FROM member_notification_events WHERE source_id=$1',[f.input.requestId])).rows[0].n,0);
  f.p.pay(f.row.checkout_session_id);await f.service.sync(f.input.requestId,'buyer');await f.service.sync(f.input.requestId,'buyer');
  const {rows}=await a.query("SELECT member_id FROM member_notification_events WHERE source_id=$1 AND kind='release_request' ORDER BY member_id",[f.input.requestId]);
  assert.deepEqual(rows.map(r=>r.member_id),['shopper-a','shopper-b']);
  const {rows:[r]}=await a.query('SELECT * FROM release_requests WHERE id=$1',[f.input.requestId]);
  assert.equal(r.state,'open');assert.equal(r.expires_at,null);
});
test('first concurrent eligible acceptance wins exactly one fulfillment order and preserves fees/shipping/payout protection',async()=>{
  const f=await paid(),id=f.input.requestId;
  const outcomes=await Promise.allSettled([f.service.accept(id,'shopper-a'),new ReleaseRequests(b,f.p.api).accept(id,'shopper-b')]);
  assert.equal(outcomes.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(outcomes.filter(r=>r.status==='rejected').length,1);
  const {rows:[r]}=await a.query('SELECT * FROM release_requests WHERE id=$1',[id]);
  const {rows:orders}=await a.query('SELECT * FROM marketplace_orders WHERE id=$1',[id]);
  assert.equal(orders.length,1);assert.equal(orders[0].seller_id,r.seller_id);
  assert.equal(orders[0].state,'paid');assert.equal(orders[0].transfer_id,null);
  assert.equal(orders[0].gross_cents,10000);assert.equal(orders[0].net_cents,r.net_cents);
  assert.equal(orders[0].shipping_details.address.postal_code,'32801');
  assert.ok(new Date(orders[0].ship_by).getTime()>Date.now()+119*3600_000);
  await f.service.accept(id,r.seller_id);
  assert.equal((await a.query('SELECT count(*)::int AS n FROM marketplace_email_deliveries WHERE order_id=$1',[id])).rows[0].n,2);
  await assert.rejects(f.service.refund(id,true),/unassigned/);
});
test('ordinary members, self purchases and unavailable payout accounts cannot claim a sale',async()=>{
  const f=await paid(),id=f.input.requestId;
  await assert.rejects(f.service.accept(id,'other-buyer'),/Only reseller/);
  await a.query("UPDATE collector_profiles SET member_type='Disney Shopper' WHERE id='buyer'");
  try{await assert.rejects(f.service.accept(id,'buyer'),/own request/);}
  finally{await a.query("UPDATE collector_profiles SET member_type='Collector' WHERE id='buyer'");}
  await assert.rejects(f.service.accept(id,'incomplete'),/Only reseller/);
  const p=provider();(p.api.v2.core.accounts as any).retrieve=async()=>({configuration:{}});
  await assert.rejects(new ReleaseRequests(a,p.api).accept(id,'shopper-a'),/payout setup/);
});
test('only owner cancellation initiates a full refund, at any age, and canceled requests cannot be accepted',async()=>{
  const f=await paid(),id=f.input.requestId;
  await assert.rejects(f.service.refund(id),/Only the owner/);assert.equal(f.p.count().refundWrites,0);
  await f.service.refund(id,true);await f.service.refund(id,true);
  await assert.rejects(f.service.accept(id,'shopper-a'),/canceled/);
  const {rows:[r]}=await a.query('SELECT * FROM release_requests WHERE id=$1',[id]);
  assert.equal(r.state,'refunded');assert.equal(f.p.count().refundWrites,1);
  assert.equal(f.p.charges.get(r.charge_id).amount_refunded,10000);
  assert.equal((await a.query('SELECT count(*)::int AS n FROM marketplace_orders WHERE id=$1',[id])).rows[0].n,0);
});
test('old requests and legacy expiry timestamps never trigger refunds or prevent shopper acceptance',async()=>{
  const f=await paid(),id=f.input.requestId;
  await a.query("UPDATE release_requests SET paid_at=now()-interval '30 days',expires_at=now()-interval '23 days' WHERE id=$1",[id]);
  const work=await a.query(RELEASE_REQUEST_RECOVERY_QUERY);
  assert.equal(work.rows.some(row=>row.id===id),false);
  await assert.rejects(f.service.refund(id),/Only the owner/);
  const visible=await releaseRequestRows(a,{id:'shopper-a',admin:false,shopper:true},id);
  assert.equal(visible.length,1);assert.equal(visible[0].expiresAt,null);
  const {rows:[event]}=await a.query("SELECT * FROM member_notification_events WHERE source_id=$1 AND member_id='shopper-a'",[id]);
  assert.equal(await notificationStillRelevant(a,event),true);
  await f.service.accept(id,'shopper-a');
  assert.equal(f.p.count().refundWrites,0);
});
test('owner cancellation racing shopper acceptance produces either one refund or one order, never both',async()=>{
  const f=await paid(),id=f.input.requestId;
  const result=await Promise.allSettled([f.service.refund(id,true),new ReleaseRequests(b,f.p.api).accept(id,'shopper-b')]);
  assert.equal(result.filter(r=>r.status==='fulfilled').length,1);
  const {rows:[row]}=await a.query('SELECT state FROM release_requests WHERE id=$1',[id]);
  const {rows:[orders]}=await a.query('SELECT count(*)::int AS n FROM marketplace_orders WHERE id=$1',[id]);
  assert.equal(orders.n+f.p.count().refundWrites,1);
  assert.equal(row.state,orders.n===1?'accepted':'refunded');
});
test('lost checkout responses retain a durable attempt and retries do not create another payment session',async()=>{
  const p=provider(),service=new ReleaseRequests(a,p.api);
  const offer=await service.saveOffer({category:'loungefly',itemId:'2026-loungefly-jollywood-gertie',itemCents:9000,shippingCents:1000,active:true});
  const quote=await fixtureQuote(offer);
  const input:ReleaseRequestCheckoutInput={requestId:randomUUID(),offerId:offer.id,offerVersion:offer.version,quoteToken:quote.quoteToken,
    address:{name:'Test',line1:'1 Test Way',city:'Orlando',state:'FL',postalCode:'32801',country:'US'}};
  p.loseCheckout();await assert.rejects(service.checkout('buyer','buyer@example.com',input,'https://app.example'),/lost checkout/);
  assert.equal((await a.query('SELECT state FROM release_requests WHERE id=$1',[input.requestId])).rows[0].state,'checkout');
  await service.checkout('buyer','buyer@example.com',input,'https://app.example');
  assert.equal(p.count().checkoutWrites,1);
  await assert.rejects(service.checkout('other-buyer','other-buyer@example.com',input,'https://app.example'),/not found/);
  await assert.rejects(service.sync(input.requestId,'other-buyer'),/not found/);
});
test('a lost refund response leaves an acceptance barrier and retry recovers the existing refund without a second refund',async()=>{
  const f=await paid(),id=f.input.requestId;
  f.p.loseRefund();await assert.rejects(f.service.refund(id,true),/lost refund/);
  assert.equal((await a.query('SELECT state FROM release_requests WHERE id=$1',[id])).rows[0].state,'refunding');
  await assert.rejects(f.service.accept(id,'shopper-a'),/canceled/);
  await f.service.refund(id,true);
  assert.equal(f.p.count().refundWrites,1);
  assert.equal((await a.query('SELECT state FROM release_requests WHERE id=$1',[id])).rows[0].state,'refunded');
});
test('stale owner pricing is rejected while existing paid snapshots stay unchanged',async()=>{
  const f=await paid();
  await f.service.saveOffer({category:'loungefly',itemId:'2026-loungefly-jollywood-gertie',itemCents:12000,shippingCents:1000,active:true});
  await assert.rejects(f.service.checkout('buyer','buyer@example.com',{...f.input,requestId:randomUUID()},'https://app.example'),/changed/);
  assert.equal((await a.query('SELECT gross_cents FROM release_requests WHERE id=$1',[f.input.requestId])).rows[0].gross_cents,10000);
});
test('private dashboards never expose a different buyer history or shipping details to shoppers',async()=>{
  const f=await paid(),id=f.input.requestId;
  assert.equal((await releaseRequestRows(a,{id:'other-buyer',admin:false,shopper:false},id)).length,0);
  const shopper=(await releaseRequestRows(a,{id:'shopper-a',admin:false,shopper:true},id))[0];
  assert.equal(shopper.isMine,false);assert.equal((shopper as any).shippingDetails,undefined);
  assert.equal((shopper as any).buyerId,undefined);
  await f.service.accept(id,'shopper-a');
  assert.equal((await releaseRequestRows(a,{id:'shopper-b',admin:false,shopper:true},id)).length,0);
  assert.equal((await releaseRequestRows(a,{id:'shopper-a',admin:false,shopper:true},id)).length,1);
});
test('unclaimed-opportunity alerts become irrelevant once accepted; email transport uses independent recipients',async()=>{
  const f=await paid(),id=f.input.requestId;
  const event={id:'test-event',source_id:id,member_id:'shopper-b',kind:'release_request',thread_id:null};
  assert.equal(await notificationStillRelevant(a,event),true);
  const recipients:string[]=[];
  await processReleaseRequestEmails(a,async(email)=>{recipients.push(email);return`email-${recipients.length}`;});
  assert.ok(recipients.includes('shopper-a@example.com'));assert.ok(recipients.includes('shopper-b@example.com'));
  await f.service.accept(id,'shopper-a');
  assert.equal(await notificationStillRelevant(a,event),false);
});
test('incorrect payment amounts and external disputes never become claimable',async()=>{
  const f=await fixture(),id=f.input.requestId;
  f.p.pay(f.row.checkout_session_id);f.p.sessions.get(f.row.checkout_session_id).amount_total++;
  await assert.rejects(f.service.sync(id,'buyer'),/amount/);
  assert.equal((await a.query('SELECT state FROM release_requests WHERE id=$1',[id])).rows[0].state,'checkout');
  f.p.sessions.get(f.row.checkout_session_id).amount_total--;
  await f.service.sync(id,'buyer');
  const {rows:[r]}=await a.query('SELECT charge_id FROM release_requests WHERE id=$1',[id]);
  f.p.charges.get(r.charge_id).disputed=true;
  await f.service.processChargeEvent(r.charge_id);
  await assert.rejects(f.service.accept(id,'shopper-a'),/canceled/);
});
test('existing quotes stay manageable after leaving New Releases without allowing new historical offers',async()=>{
  const f=await fixture();
  const historical='2026-loungefly-041';
  await assert.rejects(f.service.saveOffer({category:'loungefly',itemId:historical,itemCents:9000,shippingCents:1000,active:true}),/currently shown/);
  await a.query('UPDATE release_request_offers SET item_id=$2 WHERE id=$1',[f.row.offer_id,historical]);
  const offer=await f.service.saveOffer({category:'loungefly',itemId:historical,itemCents:9000,shippingCents:1000,active:true});
  const quote=await fixtureQuote(offer);
  const input={...f.input,requestId:randomUUID(),offerId:offer.id,offerVersion:offer.version,quoteToken:quote.quoteToken};
  await f.service.checkout('buyer','buyer@example.com',input,'https://app.example');
  await f.service.saveOffer({category:'loungefly',itemId:historical,itemCents:9000,shippingCents:1000,active:false});
  await assert.rejects(f.service.checkout('buyer','buyer@example.com',{...input,requestId:randomUUID()},'https://app.example'),/disabled/);
});
test('a manually pending Stripe refund blocks acceptance before the charge refund amount changes',async()=>{
  const f=await paid(),id=f.input.requestId;
  (f.p.api.refunds as any).list=async()=>({data:[{status:'pending',amount:10000,id:'re_pending'}]});
  await assert.rejects(f.service.accept(id,'shopper-a'),/pending.*refund/);
  assert.equal((await a.query('SELECT count(*)::int AS n FROM marketplace_orders WHERE id=$1',[id])).rows[0].n,0);
});
test('retailer-only releases cannot receive new quotes or checkout, while old offers can be paused without deleting history',async()=>{
  const f=await fixture(),itemId='2026-loungefly-november-retail-wall-e-eve';
  await assert.rejects(f.service.saveOffer({category:'loungefly',itemId,itemCents:9000,shippingCents:1000,active:true}));
  await a.query('UPDATE release_request_offers SET item_id=$2 WHERE id=$1',[f.row.offer_id,itemId]);
  await assert.rejects(f.service.checkout('buyer','buyer@example.com',{...f.input,requestId:randomUUID()},'https://app.example'));
  await a.query('UPDATE release_requests SET item_id=$2 WHERE id=$1',[f.input.requestId,itemId]);
  await assert.rejects(f.service.checkout('buyer','buyer@example.com',f.input,'https://app.example'));
  const paused=await f.service.saveOffer({category:'loungefly',itemId,itemCents:9000,shippingCents:1000,active:false});
  assert.equal(paused.active,false);
  assert.equal((await a.query('SELECT count(*)::int AS n FROM release_requests WHERE id=$1',[f.input.requestId])).rows[0].n,1);
});
