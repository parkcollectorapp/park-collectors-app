type Event={
  id?:string;member_id:string;kind:string;source_id:string;thread_id:string|null;
  announcement_name?:string|null;announcement_category?:string|null;
};
import { FIGMENT_HOLIDAY_PREORDER, isFutureReleaseDate } from "@workspace/api-zod/marketplace-policy";

// Safe summaries shared by push and the private inbox: no message text or contact details.
export function notificationPayload(event:Event, now = new Date()){
  if(event.kind==='order_delivery')return{memberId:event.member_id,title:'Your order is ready for delivery review',
    body:'Check your item and report any problems. Accept delivery to release seller funds sooner; otherwise, funds auto-release 24 hours after delivery is recorded if no issue is reported.',
    url:`/orders?order=${encodeURIComponent(event.source_id)}`,tag:`order-delivery:${event.source_id}`};
  if(event.kind==='order_issue')return{memberId:event.member_id,title:'A buyer reported an order problem',
    body:'Open the order to review the reported problem and any admin response.',
    url:`/orders?order=${encodeURIComponent(event.source_id)}`,tag:`order-issue:${event.source_id}`};
  if(event.kind==='release_announcement'&&event.source_id===FIGMENT_HOLIDAY_PREORDER.itemId)
    return{memberId:event.member_id,title:'New Figment Holiday Sweater bucket',
      body:isFutureReleaseDate(FIGMENT_HOLIDAY_PREORDER.releaseDate,now)
        ?'Coming to EPCOT November 27! Preorder for $65 plus shipping calculated before payment. Sourcing is not guaranteed.'
        :'Released at EPCOT November 27! Buy now for $65 plus shipping calculated before payment. Sourcing is not guaranteed.',
      url:`/bucket/${FIGMENT_HOLIDAY_PREORDER.itemId}`,tag:`bucket-release:${event.source_id}`};
  if(event.kind==='release_announcement')
    return{memberId:event.member_id,title:event.announcement_name?`New release: ${event.announcement_name}`:'New park merchandise release',
      body:`A verified ${event.announcement_category?.replaceAll('-',' ')??'park merchandise'} release was added to New Releases.`,
      url:event.thread_id||'/releases',tag:`catalog-release:${event.source_id}`};
  if(event.kind==='release_request')return{memberId:event.member_id,title:'Paid release request available',
    body:'A buyer has paid. The first eligible shopper to accept gets this order. Open requests to review.',url:'/release-requests',tag:`release-request:${event.source_id}`};
  if(event.kind==='release_request_update')return{memberId:event.member_id,title:'Your release request was updated',
    body:'Open requests to review acceptance or refund status.',url:'/release-requests',tag:`release-request:${event.source_id}`};
  if(event.kind==='order_assignment')return{memberId:event.member_id,title:'A paid order was assigned to you',
    body:'Open My orders to review fulfillment details and the ship-by target.',
    url:`/orders?order=${encodeURIComponent(event.source_id)}`,tag:`order-assignment:${event.source_id}`};
  if(event.kind==='order_assignment_buyer')return{memberId:event.member_id,title:'Your order seller changed',
    body:'The owner changed who will fulfill your order. Your payment remains recorded. Open My orders to review the new seller.',
    url:`/orders?order=${encodeURIComponent(event.source_id)}`,tag:`order-assignment:${event.source_id}`};
  if(event.kind==='order_assignment_removed')return{memberId:event.member_id,title:'A marketplace order was reassigned',
    body:'The owner reassigned this order. You are no longer responsible for fulfilling it.',
    url:'/orders',tag:`order-assignment:${event.source_id}`};
  if(event.kind==='wishlist')return{memberId:event.member_id,title:'An item on your wishlist is for sale!',
    body:'A matching Marketplace listing is now available. Tap to view it.',url:`/listings/${encodeURIComponent(event.source_id)}`,tag:`wishlist:${event.source_id}`};
  if(event.kind==='offer')return{memberId:event.member_id,title:'Marketplace offer update',
    body:'You have a new offer or response. Open Offers to review.',url:'/offers',tag:`offer:${event.source_id}`};
  if(event.kind==='message')return{memberId:event.member_id,title:'New private message',body:'You have a new message. Sign in to read and reply.',
    url:event.thread_id?`/messages/${encodeURIComponent(event.thread_id)}`:'/messages',tag:`chat:${event.thread_id}`};
  if(event.kind==='sale')return{memberId:event.member_id,title:'You made a sale!',body:'Payment was confirmed. Open My orders and ship by the deadline shown on your order.',
    url:'/orders',tag:`sale:${event.source_id}`};
  if(event.kind==='owner_marketplace_purchase')return{memberId:event.member_id,title:'New Marketplace purchase',
    body:'A buyer’s payment was confirmed. Open the Owner Dashboard to review the order.',
    url:'/admin',tag:`owner-marketplace-purchase:${event.source_id}`};
  if(event.kind==='support_message')return{memberId:event.member_id,title:'New member support message',
    body:'A member sent a message to the support inbox.',url:'/admin/support',tag:`support-message:${event.source_id}`};
  if(event.kind==='catalog_submission_update'){
    const approved=event.source_id.startsWith('approved:');
    return{memberId:event.member_id,title:approved?'Your catalog item was approved':'Your catalog suggestion was reviewed',
      body:approved?'The owner added the item to the shared catalog and your collection.':'The owner reviewed this suggestion and did not add it to the catalog.',
      url:approved?'/collection':'/catalog',tag:`catalog-discovery:${event.source_id}`};
  }
  return{memberId:event.member_id,title:'New notification',body:'Open the app to view this update.',url:'/',tag:event.source_id};
}
