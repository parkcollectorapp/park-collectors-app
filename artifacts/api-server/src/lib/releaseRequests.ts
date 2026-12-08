import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import type Stripe from 'stripe';
import { db, bucketsTable, type PoolClient } from '@workspace/db';
import { referenceCatalogItems, isReferenceNewRelease, type ReferenceCategory } from '@workspace/api-zod/reference-catalog';
import { MARKETPLACE_FEES, SHIPPING_DEADLINE_POLICY, FIGMENT_HOLIDAY_PREORDER, isCalculatedRelease, isFutureReleaseDate } from '@workspace/api-zod/marketplace-policy';
import type { ReleaseRequestCheckoutInput, ReleaseRequestOfferInput } from '@workspace/api-zod';
import { loadCatalogDesigns } from './catalogDesignStore';
import { Marketplace, } from './marketplace';
import { MarketplaceError, saleAmounts } from './marketplacePolicy';
import { validateDeliveryAddress, calculateShipping, verifyShippingQuote, assertShippingPaymentMode, type ShippingQuote } from './marketplaceShipping';
import { MARKETPLACE_CHECKOUT_OPTIONS } from './checkoutPaymentMethods';
import { enqueueMarketplaceEmails } from './marketplaceEmails';

export type RequestSql = Pick<PoolClient,'query'>;
type Row = {
  id:string;offer_id:string;offer_version:string;buyer_id:string;category:string;item_id:string;title:string;
  item_cents:number;shipping_cents:number;gross_cents:number;fee_cents:number;net_cents:number;
  platform_fee_cents:number;processing_fee_cents:number;fee_model:string;shipping_details:ReturnType<typeof validateDeliveryAddress>;
  state:string;checkout_session_id:string|null;payment_intent_id:string|null;charge_id:string|null;
  paid_at:Date|null;expires_at:Date|null;seller_id:string|null;order_id:string|null;refund_id:string|null;
  shipping_quote:ShippingQuote|null;
};
export const releaseCategory = (category:string) => ({sippers:'sipper',pins:'pin',medallions:'medallion','ice-cream-buckets':'ice-cream-bucket'}[category] ?? category) as 'bucket'|'sipper'|'pin'|'loungefly'|'medallion'|'ears'|'ice-cream-bucket';

export function preorderShippingListing(offer:{id:string;version:string;item_cents:number}) {
  // The identity binds the signed rate to this exact offer/version and price.
  return {id:0,bucket_id:`release:${offer.id}:${offer.version}`,price:offer.item_cents/100,
    seller_zip:FIGMENT_HOLIDAY_PREORDER.shipFromPostalCode,package_weight_oz:null};
}

async function catalogTitle(category:string,id:string,requireNew:boolean) {
  if(category==='bucket'){
    const resolver=await loadCatalogDesigns();
    const rows=await db.select().from(bucketsTable);
    const designs=requireNew?resolver.upcomingDesigns(rows):rows;
    const design=designs.find(item=>item.id===id);
    if(design) return design.name;
  }else{
    const item=referenceCatalogItems.find(item=>item.id===id&&item.category===category as ReferenceCategory);
    const monthStart=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()).slice(0,7)+'-01';
    if(item && (!requireNew || isReferenceNewRelease(item,monthStart))) return item.name;
  }
  throw new MarketplaceError('Choose an item currently shown in New Releases.',400);
}

async function futureReleaseDate(category:string,id:string):Promise<string|null>{
  if(category==='bucket'){
    const resolver=await loadCatalogDesigns();
    const rows=await db.select().from(bucketsTable);
    const design=resolver.groupCatalogRecords(rows).find(item=>item.id===id);
    return design?.releases.map(release=>release.releaseDate).filter(date=>isFutureReleaseDate(date)).sort()[0]??null;
  }
  const item=referenceCatalogItems.find(record=>record.id===id&&record.category===category as ReferenceCategory);
  const date=item?.releaseDate;
  return date && isFutureReleaseDate(date)?date:null;
}

export async function notifyReleaseRequest(sql:RequestSql,id:string,kind:'available'|'accepted'|'refunded') {
  if(kind==='available'){
    await sql.query(`INSERT INTO member_notification_events(id,member_id,kind,source_id)
      SELECT 'release-request:'||$1||':'||p.id,p.id,'release_request',$1 FROM collector_profiles p
      JOIN release_requests r ON r.id=$1
      WHERE p.member_type='Disney Shopper' AND p.group_confirmed=true AND p.id<>r.buyer_id
      ON CONFLICT(id) DO NOTHING`,[id]);
  }else{
    await sql.query(`INSERT INTO member_notification_events(id,member_id,kind,source_id)
      SELECT 'release-request:'||$2||':'||id,buyer_id,'release_request_update',id
      FROM release_requests WHERE id=$1 ON CONFLICT(id) DO NOTHING`,[id,kind]);
  }
}

/** Every transition uses a transaction-scoped per-request lock across replicas.
 * Payment-provider writes additionally use durable idempotency keys. */
export class ReleaseRequests {
  constructor(private sql:RequestSql,private stripe:Stripe){}
  private async locked<T>(id:string,work:()=>Promise<T>) {
    await this.sql.query('BEGIN');
    try{
      await this.sql.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`release-request:${id}`]);
      const result=await work();
      await this.sql.query('COMMIT');
      return result;
    }catch(error){await this.sql.query('ROLLBACK');throw error;}
  }
  private async row(id:string) {
    const {rows:[row]}=await this.sql.query<Row>('SELECT * FROM release_requests WHERE id=$1 FOR UPDATE',[id]);
    if(!row) throw new MarketplaceError('Request not found.',404);
    return row;
  }
  async quoteShipping(buyer:string,input:{offerId:string;offerVersion:string;postalCode:string}) {
    const {rows:[offer]}=await this.sql.query('SELECT * FROM release_request_offers WHERE id=$1',[input.offerId]);
    if(!offer?.active||offer.version!==input.offerVersion) throw new MarketplaceError('The owner changed or disabled this price. Refresh before paying.',409);
    if(!isCalculatedRelease(offer.category,offer.item_id)) throw new MarketplaceError('Choose a valid release request.',400);
    await catalogTitle(offer.category,offer.item_id,false);
    const quote=await calculateShipping(preorderShippingListing(offer),buyer,input.postalCode);
    assertShippingPaymentMode(quote, this.stripe.getApiField('apiKey')?.startsWith('sk_test_')??false);
    return quote;
  }
  async saveOffer(input:ReleaseRequestOfferInput) {
    const {rows:[existing]}=await this.sql.query('SELECT id,title FROM release_request_offers WHERE category=$1 AND item_id=$2',[input.category,input.itemId]);
    const title=!input.active&&existing ? existing.title : await catalogTitle(input.category,input.itemId,input.active&&!existing);
    const shippingCents=0;
    saleAmounts(input.itemCents/100,shippingCents/100,{productCategory:releaseCategory(input.category)});
    const {rows:[offer]}=await this.sql.query(`INSERT INTO release_request_offers
      (id,category,item_id,title,item_cents,shipping_cents,active,version)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(category,item_id) DO UPDATE SET
      title=excluded.title,item_cents=excluded.item_cents,shipping_cents=excluded.shipping_cents,
      active=excluded.active,version=excluded.version,stripe_price_id=NULL,updated_at=now() RETURNING *`,
    [randomUUID(),input.category,input.itemId,title,input.itemCents,shippingCents,input.active,randomUUID()]);
    return offer;
  }
  async checkout(buyer:string,email:string,input:ReleaseRequestCheckoutInput,origin:string) {
    const lock=`release-request:${input.requestId}`;
    await this.sql.query('SELECT pg_advisory_lock(hashtextextended($1,0))',[lock]);
    let transaction=false;
    try{
      await this.sql.query('BEGIN');transaction=true;
      let {rows:[row]}=await this.sql.query<Row>('SELECT * FROM release_requests WHERE id=$1 FOR UPDATE',[input.requestId]);
      if(row){
        if(row.buyer_id!==buyer) throw new MarketplaceError('Request not found.',404);
        if(row.offer_id!==input.offerId || row.offer_version!==input.offerVersion)
          throw new MarketplaceError('This checkout attempt belongs to a different offer. Start a new request.',409);
        if(row.state!=='checkout') throw new MarketplaceError('This request has already been paid or closed. Review My requests.',409);
        await catalogTitle(row.category,row.item_id,false);
      }else{
        const {rows:[offer]}=await this.sql.query('SELECT * FROM release_request_offers WHERE id=$1 FOR UPDATE',[input.offerId]);
        if(!offer?.active||offer.version!==input.offerVersion) throw new MarketplaceError('The owner changed or disabled this price. Refresh before paying.',409);
        // An owner-enabled quote can remain open after its release month ends;
        // it stays manageable until the owner explicitly pauses it.
        await catalogTitle(offer.category,offer.item_id,false);
        let quote:ShippingQuote|null=null;
        if(isCalculatedRelease(offer.category,offer.item_id)){
          if(!input.quoteToken) throw new MarketplaceError('Calculate shipping before paying.',400);
          quote=verifyShippingQuote(input.quoteToken,preorderShippingListing(offer),buyer);
          assertShippingPaymentMode(quote,this.stripe.getApiField('apiKey')?.startsWith('sk_test_')??false);
        }
        const amounts=saleAmounts(offer.item_cents/100,(quote?.shippingCents??offer.shipping_cents)/100,{productCategory:releaseCategory(offer.category)});
        const address=validateDeliveryAddress(input.address,quote??{postalCode:input.address.postalCode} as ShippingQuote);
        // Immutable quote/payment snapshot: later owner edits cannot reprice this purchase.
        const result=await this.sql.query<Row>(`INSERT INTO release_requests
          (id,offer_id,offer_version,buyer_id,category,item_id,title,item_cents,shipping_cents,gross_cents,
          fee_cents,platform_fee_cents,processing_fee_cents,fee_model,net_cents,shipping_details,shipping_quote)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17) RETURNING *`,
        [input.requestId,offer.id,offer.version,buyer,offer.category,offer.item_id,offer.title,amounts.itemCents,amounts.shippingCents,
          amounts.grossCents,amounts.feeCents,amounts.platformFeeCents,amounts.processingFeeCents,MARKETPLACE_FEES.model,amounts.netCents,address,quote]);
        row=result.rows[0];
      }
      // A resumed attempt keeps its original quote and total. A different
      // destination must be a deliberately new attempt, never a silent reprice.
      if(row.shipping_quote){
        const delivery=validateDeliveryAddress(input.address,row.shipping_quote);
        // JSONB normalizes object-key order; compare values, not serialized order.
        const saved=structuredClone(row.shipping_details);
        if(saved.address.line2===undefined) delete delivery.address.line2;
        if(!isDeepStrictEqual(delivery,saved))
          throw new MarketplaceError('This checkout already has a saved delivery address. Check the existing request or explicitly start another purchase for a different address.',409);
      }
      // Commit before any provider writes. The session-level lock remains held
      // across this commit, so concurrent checkout/webhook/sync cannot race it.
      await this.sql.query('COMMIT');transaction=false;
      const {rows:[age]}=await this.sql.query("SELECT created_at<now()-interval '23 hours' AS old FROM release_requests WHERE id=$1",[row.id]);
      if(!row.checkout_session_id && age.old) throw new MarketplaceError('This old checkout needs owner review; a second session will not be created.',409);
      let session:Stripe.Checkout.Session;
      if(row.checkout_session_id) session=await this.stripe.checkout.sessions.retrieve(row.checkout_session_id);
      else{
        const {rows:[offer]}=await this.sql.query('SELECT * FROM release_request_offers WHERE id=$1 FOR UPDATE',[row.offer_id]);
        // Pricing identity comes from the request snapshot, never the current offer.
        const calculated=!!row.shipping_quote;
        const priceIdentity=calculated?row.id:`${row.offer_id}:${row.offer_version}`;
        let priceId=!calculated&&offer.version===row.offer_version?offer.stripe_price_id:null;
        if(!priceId){
          const product=await this.stripe.products.create({name:row.title,metadata:{releaseOfferId:row.offer_id}},
            {idempotencyKey:`release-product:${priceIdentity}`});
          const price=await this.stripe.prices.create({product:product.id,currency:'usd',unit_amount:row.gross_cents},
            {idempotencyKey:`release-price:${priceIdentity}`});
          priceId=price.id;
          if(!calculated) await this.sql.query('UPDATE release_request_offers SET stripe_price_id=$2 WHERE id=$1 AND version=$3',[row.offer_id,priceId,row.offer_version]);
        }
        const preorderReleaseDate=await futureReleaseDate(row.category,row.item_id);
        session=await this.stripe.checkout.sessions.create({
          ...MARKETPLACE_CHECKOUT_OPTIONS,mode:'payment',customer_email:email,client_reference_id:row.id,
          line_items:[{price:priceId,quantity:1}],
          payment_intent_data:{transfer_group:row.id,metadata:{releaseRequestId:row.id},shipping:row.shipping_details},
          metadata:{releaseRequestId:row.id},
          success_url:`${origin}/release-requests?request=${row.id}`,
          cancel_url:`${origin}/release-requests?request=${row.id}`,
           custom_text:{submit:{message:`Prepaid sourcing request. ${preorderReleaseDate?`Release date ${preorderReleaseDate}; shipping is due within 5 days after release or acceptance, whichever is later. `:'Shopper ships within 5 days of acceptance. '}First shopper to accept fulfills it. Owner can cancel and fully refund unassigned orders. Total includes shipping; existing processing is deducted from seller proceeds. No automatic cancellation.`}},
        },{idempotencyKey:`release-checkout:${row.id}`});
        await this.sql.query('UPDATE release_requests SET checkout_session_id=$2 WHERE id=$1',[row.id,session.id]);
      }
      if(!session.url||session.status!=='open') throw new MarketplaceError('This checkout is no longer open. Verify its status in My requests.',409);
      return {requestId:row.id,url:session.url};
    }catch(error){
      if(transaction) await this.sql.query('ROLLBACK');
      throw error;
    }finally{await this.sql.query('SELECT pg_advisory_unlock(hashtextextended($1,0))',[lock]);}
  }
  async sync(id:string,actor?:string) {
    return this.locked(id,async()=>{
      const row=await this.row(id);
      if(actor && row.buyer_id!==actor) throw new MarketplaceError('Request not found.',404);
      if(row.state!=='checkout'||!row.checkout_session_id) return;
      const session=await this.stripe.checkout.sessions.retrieve(row.checkout_session_id);
      if(session.metadata?.releaseRequestId!==id||session.client_reference_id!==id) throw new MarketplaceError('Payment identity mismatch; owner review required.');
      if(session.status==='expired'&&session.payment_status!=='paid'){
        await this.sql.query("UPDATE release_requests SET state='canceled' WHERE id=$1",[id]);return;
      }
      if(session.payment_status!=='paid') return;
      const piId=typeof session.payment_intent==='string'?session.payment_intent:session.payment_intent?.id;
      if(!piId||session.currency!=='usd'||session.amount_total!==row.gross_cents) throw new MarketplaceError('Payment amount is not verified.');
      const pi=await this.stripe.paymentIntents.retrieve(piId);
      const chargeId=typeof pi.latest_charge==='string'?pi.latest_charge:pi.latest_charge?.id;
      if(pi.status!=='succeeded'||pi.currency!=='usd'||pi.amount_received!==row.gross_cents||
        pi.metadata.releaseRequestId!==id||!chargeId) throw new MarketplaceError('Payment is not verified.');
      const charge=await this.stripe.charges.retrieve(chargeId);
      if(charge.amount!==row.gross_cents||charge.currency!=='usd'||!charge.paid) throw new MarketplaceError('Charge is not verified.');
      const paidAt=new Date(charge.created*1000);
      const state=charge.disputed?'disputed':charge.refunded?'refunded':charge.amount_refunded>0?'disputed':'open';
      await this.sql.query(`UPDATE release_requests SET state=$2,payment_intent_id=$3,charge_id=$4,paid_at=$5,expires_at=NULL WHERE id=$1`,
        [id,state,piId,charge.id,paidAt]);
      if(state==='open') await notifyReleaseRequest(this.sql,id,'available');
    });
  }
  async processCheckoutEvent(sessionId:string,id:string) {
    // Verified raw webhook still retrieves the real Stripe session in sync().
    await this.locked(id,async()=>{
      const row=await this.row(id);
      if(row.checkout_session_id && row.checkout_session_id!==sessionId) throw new MarketplaceError('Payment identity mismatch.');
      await this.sql.query('UPDATE release_requests SET checkout_session_id=$2 WHERE id=$1',[id,sessionId]);
    });
    await this.sync(id);
  }
  async processChargeEvent(chargeId:string) {
    const {rows}=await this.sql.query('SELECT id FROM release_requests WHERE charge_id=$1 AND order_id IS NULL',[chargeId]);
    for(const {id} of rows) await this.locked(id,async()=>{
      const row=await this.row(id);
      if(row.order_id) return; // Existing Marketplace owns accepted-order events.
      const charge=await this.stripe.charges.retrieve(chargeId);
      if(charge.amount!==row.gross_cents||charge.currency!=='usd') throw new MarketplaceError('Payment mismatch needs owner review.');
      if(charge.disputed||charge.amount_refunded>0&&!charge.refunded)
        await this.sql.query("UPDATE release_requests SET state='disputed' WHERE id=$1",[id]);
      else if(charge.refunded){
        await this.sql.query("UPDATE release_requests SET state='refunded' WHERE id=$1",[id]);
        await notifyReleaseRequest(this.sql,id,'refunded');
      }
    });
  }
  async decline(id:string,seller:string) {
    return this.locked(id,async()=>{
      const row=await this.row(id);
      const {rows:[profile]}=await this.sql.query("SELECT 1 FROM collector_profiles WHERE id=$1 AND member_type='Disney Shopper' AND group_confirmed=true",[seller]);
      if(!profile) throw new MarketplaceError('Only reseller/shopper accounts can decline requests.',403);
      if(row.buyer_id===seller) throw new MarketplaceError('You cannot decline your own purchase.',409);
      if(row.state!=='open') throw new MarketplaceError('This request is no longer available.',409);
      await this.sql.query(`UPDATE release_requests SET declined_by=array_append(declined_by,$2)
        WHERE id=$1 AND NOT ($2=ANY(declined_by))`,[id,seller]);
      await this.sql.query(`UPDATE member_notification_events SET read_at=coalesce(read_at,now())
        WHERE source_id=$1 AND member_id=$2 AND kind='release_request'`,[id,seller]);
    });
  }
  async accept(id:string,seller:string) {
    return this.locked(id,async()=>{
      const row=await this.row(id);
      if(row.seller_id===seller&&row.state==='accepted') return;
      const {rows:[profile]}=await this.sql.query("SELECT 1 FROM collector_profiles WHERE id=$1 AND member_type='Disney Shopper' AND group_confirmed=true",[seller]);
      if(!profile) throw new MarketplaceError('Only reseller/shopper accounts can accept requests.',403);
      if(row.buyer_id===seller) throw new MarketplaceError('You cannot fulfill your own request.',409);
      const {rows:[ready]}=await this.sql.query("SELECT 1 FROM release_requests WHERE id=$1 AND state='open' AND NOT ($2=ANY(declined_by))",[id,seller]);
      if(!ready) throw new MarketplaceError('Another shopper has already accepted this request, or the owner has canceled it.',409);
      if(!row.charge_id||!row.paid_at) throw new MarketplaceError('Verified payment is required.');
      const payout=await new Marketplace(this.sql,this.stripe).payoutStatus(seller);
      if(!payout.ready) throw new MarketplaceError('Finish your Stripe payout setup in the reseller dashboard before accepting.',409);
      const {rows:[account]}=await this.sql.query('SELECT stripe_account_id FROM seller_payout_accounts WHERE member_id=$1',[seller]);
      const charge=await this.stripe.charges.retrieve(row.charge_id);
      if(!charge.paid||charge.refunded||charge.disputed||charge.amount_refunded>0||charge.amount!==row.gross_cents||charge.currency!=='usd')
        throw new MarketplaceError('A refunded, disputed or unverified payment cannot be accepted.');
      const refunds=await this.stripe.refunds.list({charge:row.charge_id,limit:100});
      if(refunds.data.some(refund=>['pending','requires_action','succeeded'].includes(refund.status??'')))
        throw new MarketplaceError('A payment with a pending or completed refund cannot be accepted.',409);
      const releaseDate=await futureReleaseDate(row.category,row.item_id);
      const {rows:[claimed]}=await this.sql.query(`UPDATE release_requests SET state='accepted',seller_id=$2,order_id=$1
        WHERE id=$1 AND state='open' RETURNING id`,[id,seller]);
      if(!claimed) throw new MarketplaceError('This request is no longer available.',409);
      // Lock held through insertion: exactly one paid fulfillment order is made.
      // Reuse the request ID as transfer_group so Stripe transfers are recoverable.
      await this.sql.query(`INSERT INTO marketplace_orders(id,buyer_id,seller_id,bucket_id,bucket_name,seller_account_id,state,
        item_cents,shipping_cents,gross_cents,fee_cents,platform_fee_cents,processing_fee_cents,fee_model,net_cents,
        checkout_session_id,payment_intent_id,charge_id,shipping_details,paid_at,fulfillment_policy,ship_by,shipping_quote)
        VALUES($1,$2,$3,$4,$5,$6,'paid',$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,
        GREATEST(now(),$21::timestamptz)+interval '120 hours',$22)`,
      [id,row.buyer_id,seller,row.item_id,row.title,account.stripe_account_id,row.item_cents,row.shipping_cents,row.gross_cents,
        row.fee_cents,row.platform_fee_cents,row.processing_fee_cents,row.fee_model,row.net_cents,
        row.checkout_session_id,row.payment_intent_id,row.charge_id,row.shipping_details,row.paid_at,SHIPPING_DEADLINE_POLICY.version,
        releaseDate?`${releaseDate} 23:59:59 America/New_York`:null,row.shipping_quote]);
      await notifyReleaseRequest(this.sql,id,'accepted');
      await enqueueMarketplaceEmails(this.sql,id,'paid');
    });
  }
  async refund(id:string,ownerRequested=false) {
    const proceed=await this.locked(id,async()=>{
      const row=await this.row(id);
      if(row.state==='refunded') return false;
      if(row.order_id||!row.charge_id||!['open','refunding','refund_failed'].includes(row.state))
        throw new MarketplaceError('Only unassigned paid requests can be refunded here.',409);
      if(!ownerRequested&&row.state==='open')
        throw new MarketplaceError('Only the owner can initiate cancellation and refund.',403);
      await this.sql.query("UPDATE release_requests SET state='refunding' WHERE id=$1",[id]);
      return true;
    });
    if(!proceed) return;
    // Persist the no-acceptance barrier BEFORE a refund can leave the process.
    return this.locked(id,async()=>{
      const row=await this.row(id);
      if(row.state==='refunded') return;
      if(row.order_id||row.state!=='refunding'||!row.charge_id) throw new MarketplaceError('Request cannot be refunded here.');
      const charge=await this.stripe.charges.retrieve(row.charge_id);
      if(charge.disputed||charge.currency!=='usd'||charge.amount!==row.gross_cents) throw new MarketplaceError('Payment needs owner review before refunding.');
      const refunds=await this.stripe.refunds.list({charge:row.charge_id,limit:100});
      let refund=refunds.data.find(r=>r.amount===row.gross_cents&&['succeeded','pending','requires_action'].includes(r.status??''));
      if(!refund){
        if(charge.amount_refunded>0||charge.refunded) throw new MarketplaceError('A partial or unmatched refund requires owner review.');
        refund=await this.stripe.refunds.create({charge:row.charge_id,amount:row.gross_cents,metadata:{releaseRequestId:id}},
          {idempotencyKey:`release-refund:${id}:${row.refund_id??'initial'}`});
      }
      const succeeded=refund.status==='succeeded';
      await this.sql.query(`UPDATE release_requests SET state=$2,refund_id=$3,refund_error=NULL,
        retry_at=CASE WHEN $2='refunded' THEN NULL ELSE now()+interval '15 minutes' END WHERE id=$1`,
      [id,succeeded?'refunded':refund.status==='failed'||refund.status==='canceled'?'refund_failed':'refunding',refund.id]);
      if(succeeded) await notifyReleaseRequest(this.sql,id,'refunded');
    });
  }
}
