type Event={id?:string;member_id:string;kind:string;source_id:string;thread_id:string|null};
import { FIGMENT_HOLIDAY_PREORDER } from "@workspace/api-zod/marketplace-policy";

// Safe summaries shared by push and the private inbox: no message text or contact details.
export function notificationPayload(event:Event){
  if(event.kind==='release_announcement'&&event.source_id===FIGMENT_HOLIDAY_PREORDER.itemId)
    return{memberId:event.member_id,title:'New Figment Holiday Sweater bucket',
      body:'Coming to EPCOT November 27! Preorder for $55 plus shipping calculated before payment. Sourcing is not guaranteed.',
      url:`/bucket/${FIGMENT_HOLIDAY_PREORDER.itemId}`,tag:`bucket-release:${event.source_id}`};
  if(event.kind==='release_request')return{memberId:event.member_id,title:'Paid release request available',
    body:'A buyer has paid. The first eligible shopper to accept gets this order. Open requests to review.',url:'/release-requests',tag:`release-request:${event.source_id}`};
  if(event.kind==='release_request_update')return{memberId:event.member_id,title:'Your release request was updated',
    body:'Open requests to review acceptance or refund status.',url:'/release-requests',tag:`release-request:${event.source_id}`};
  if(event.kind==='wishlist')return{memberId:event.member_id,title:'An item on your wishlist is for sale!',
    body:'A matching Marketplace listing is now available. Tap to view it.',url:`/listings/${encodeURIComponent(event.source_id)}`,tag:`wishlist:${event.source_id}`};
  if(event.kind==='offer')return{memberId:event.member_id,title:'Marketplace offer update',
    body:'You have a new offer or response. Open Marketplace to review.',url:'/listings#offers',tag:`offer:${event.source_id}`};
  if(event.kind==='message')return{memberId:event.member_id,title:'New private message',body:'You have a new message. Sign in to read and reply.',
    url:event.thread_id?`/messages/${encodeURIComponent(event.thread_id)}`:'/messages',tag:`chat:${event.thread_id}`};
  if(event.kind==='sale')return{memberId:event.member_id,title:'You made a sale!',body:'Payment was confirmed. Open My orders and ship by the deadline shown on your order.',
    url:'/orders',tag:`sale:${event.source_id}`};
  return{memberId:event.member_id,title:'New notification',body:'Open the app to view this update.',url:'/',tag:event.source_id};
}
