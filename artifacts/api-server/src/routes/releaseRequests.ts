import { Router, type Request, type Response } from 'express';
import { pool } from '@workspace/db';
import {
  SaveReleaseRequestOfferBody,SaveReleaseRequestOfferResponse,CheckoutReleaseRequestBody,CheckoutReleaseRequestResponse,
  GetReleaseRequestsResponse,SyncReleaseRequestParams,SyncReleaseRequestResponse,
  QuoteReleaseRequestShippingBody,QuoteReleaseRequestShippingResponse,
} from '@workspace/api-zod';
import { currentUserId,isAdminEmail } from '../lib/collectorAccess';
import { getMembership } from '../lib/membershipAccess';
import { getStripeClient,stripeReady } from '../stripeClient';
import { MarketplaceError } from '../lib/marketplacePolicy';
import { ReleaseRequests } from '../lib/releaseRequests';
import { kickMemberNotifications } from '../lib/memberNotifications';
import { referenceItemById } from '@workspace/api-zod/reference-catalog';

const router=Router();
export const offerResponse=(row:any)=>({
  id:row.id,category:row.category,itemId:row.item_id,title:row.title,itemCents:row.item_cents,
  shippingCents:0,active:row.active&&(row.category==='bucket'||referenceItemById.get(row.item_id)?.category===row.category),version:row.version,
});
async function viewer(req:Request) {
  const id=currentUserId(req);
  if(!id) throw new MarketplaceError('Sign in to use release requests.',401);
  const {rows:[profile]}=await pool.query('SELECT id,email,member_type,group_confirmed FROM collector_profiles WHERE id=$1',[id]);
  if(!profile?.group_confirmed||!(await getMembership(id))?.hasAccess) throw new MarketplaceError('Complete your collector profile first.',403);
  return {id,email:profile.email as string,admin:isAdminEmail(profile.email),shopper:profile.member_type==='Disney Shopper'};
}
function origin(req:Request) {
  const configured=[process.env.REPLIT_DOMAINS,process.env.REPLIT_DEV_DOMAIN].filter(Boolean)
    .flatMap(value=>value!.split(',')).map(value=>`https://${value.trim()}`);
  if(process.env.POPCORN_APP_URL) configured.push(new URL(process.env.POPCORN_APP_URL).origin);
  const value=req.get('origin');
  if(!value||!configured.includes(value)) throw new MarketplaceError('Open this request from the app.',403);
  return value;
}
export async function releaseRequestRows(sql:Pick<typeof pool,'query'>,user:{id:string;admin:boolean;shopper:boolean},id?:string) {
  const {rows}=await sql.query(`SELECT r.*,s.name AS seller_name,($1=ANY(r.declined_by)) AS declined FROM release_requests r
    LEFT JOIN collector_profiles s ON s.id=r.seller_id
    WHERE ($4::text IS NULL OR r.id=$4) AND (
      r.buyer_id=$1 OR r.seller_id=$1 OR $2 OR
      ($3 AND r.buyer_id<>$1 AND r.state='open' AND NOT ($1=ANY(r.declined_by))))
    ORDER BY r.created_at DESC LIMIT 200`,[user.id,user.admin,user.shopper,id??null]);
  return rows.map(row=>({
    id:row.id,title:row.title,category:row.category,itemId:row.item_id,state:row.state,
    itemCents:row.item_cents,shippingCents:row.shipping_cents,grossCents:row.gross_cents,
    sellerNetCents:user.admin||user.shopper?row.net_cents:null,isMine:row.buyer_id===user.id,
    declined:!!row.declined,
    createdAt:row.created_at.toISOString(),paidAt:row.paid_at?.toISOString()??null,expiresAt:null,
    orderId:row.order_id,sellerName:row.seller_name??null,
  }));
}
function run(handler:(req:Request,res:Response)=>Promise<void>) {
  return async(req:Request,res:Response)=>{
    if(res.headersSent) return;
    res.setHeader('Cache-Control','private, no-store');
    try{
      if(req.method!=='GET') origin(req);
      await handler(req,res);
    }catch(error){
      if(error instanceof MarketplaceError){res.status(error.status).json({error:error.message});return;}
      req.log?.error({err:error},'Release request failed');
      res.status(503).json({error:'The request could not be completed. Refresh and retry the same attempt; do not submit a second payment.'});
    }
  };
}
async function service<T>(work:(service:ReleaseRequests)=>Promise<T>) {
  if(!stripeReady()) throw new MarketplaceError('Stripe payments are not ready. No payment was started.',503);
  const sql=await pool.connect();
  try{return await work(new ReleaseRequests(sql,getStripeClient()));}
  finally{sql.release();kickMemberNotifications();}
}
router.get('/collectors/release-requests',run(async(req,res)=>{
  const user=await viewer(req);
  const [{rows:offers},requests]=await Promise.all([
    pool.query('SELECT * FROM release_request_offers WHERE active=true OR $1 ORDER BY updated_at DESC',[user.admin]),
    releaseRequestRows(pool,user),
  ]);
  const visibleOffers=offers.map(offerResponse).filter(offer=>user.admin||offer.active);
  res.json(GetReleaseRequestsResponse.parse({isOwner:user.admin,isShopper:user.shopper,offers:visibleOffers,requests}));
}));
router.put('/collectors/release-requests/offers',run(async(req,res)=>{
  const user=await viewer(req);
  if(!user.admin) throw new MarketplaceError('Only the owner can set request prices.',403);
  const input=SaveReleaseRequestOfferBody.safeParse(req.body);
  if(!input.success) throw new MarketplaceError('Enter a valid item price and catalog item. Shipping is calculated at checkout.',400);
  res.json(SaveReleaseRequestOfferResponse.parse(offerResponse(await service(s=>s.saveOffer(input.data)))));
}));
router.post('/collectors/release-requests/checkout',run(async(req,res)=>{
  const user=await viewer(req);
  const input=CheckoutReleaseRequestBody.safeParse(req.body);
  if(!input.success) throw new MarketplaceError('Enter a complete delivery address and select the current owner price.',400);
  res.json(CheckoutReleaseRequestResponse.parse(await service(s=>s.checkout(user.id,user.email,input.data,origin(req)))));
}));
router.post('/collectors/release-requests/shipping-quote',run(async(req,res)=>{
  const user=await viewer(req);
  const input=QuoteReleaseRequestShippingBody.safeParse(req.body);
  if(!input.success) throw new MarketplaceError('Choose the current preorder and enter a valid US ZIP code.',400);
  res.json(QuoteReleaseRequestShippingResponse.parse(await service(s=>s.quoteShipping(user.id,input.data))));
}));
for(const action of ['sync','accept','decline','refund'] as const){
  router.post(`/collectors/release-requests/:id/${action}`,run(async(req,res)=>{
    const user=await viewer(req);
    const params=SyncReleaseRequestParams.safeParse(req.params);
    if(!params.success) throw new MarketplaceError('Invalid request.',400);
    const {id}=params.data;
    if(action==='refund'&&!user.admin) throw new MarketplaceError('Only the owner can refund unassigned requests.',403);
    if(action==='accept'&&!user.shopper) throw new MarketplaceError('Only reseller/shopper accounts can accept.',403);
    if(action==='decline'){
      if(!user.shopper) throw new MarketplaceError('Only reseller/shopper accounts can decline.',403);
      await service(s=>s.decline(id,user.id));
      res.status(204).end();
      return;
    }
    await service(s=>action==='sync'?s.sync(id,user.id):action==='accept'?s.accept(id,user.id):s.refund(id,true));
    const [row]=await releaseRequestRows(pool,user,id);
    if(!row) throw new MarketplaceError('Request not found.',404);
    res.json(SyncReleaseRequestResponse.parse(row));
  }));
}
export default router;
