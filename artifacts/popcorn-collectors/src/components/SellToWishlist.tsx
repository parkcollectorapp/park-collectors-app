import { useState } from 'react';
import { Link } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { useGetListings, useShareWishlistSale, getGetListingsQueryKey, getGetChatConversationsQueryKey, type Listing } from '@workspace/api-client-react';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { apiFailure } from './CollectorProfileGate';
import './wishlist-sale.css';

export type WishlistSaleItem = {kind:'bucket'|'reference';id:string;name:string};
export function matchingWishlistListings(listings:Listing[],sellerId:string,item:WishlistSaleItem) {
  return listings.filter(l=>l.memberId===sellerId && l.reviewStatus==='approved' && l.status==='listed'
    && (l.quantityAvailable??1)>0 && (l.type==='sale'||l.type==='both')
    && (item.kind==='bucket' ? l.bucketId===item.id : l.referenceItemId===item.id));
}
export function wishlistSalePath(memberId:string,memberName:string,item:WishlistSaleItem) {
  const params=new URLSearchParams({[item.kind==='bucket'?'bucketId':'referenceItemId']:item.id,
    wishFor:memberId,wishForName:memberName});
  return `/listings?${params}`;
}
export function SellToWishlist({memberId,memberName,sellerId,item}:{
  memberId:string;memberName:string;sellerId:string;item:WishlistSaleItem;
}) {
  const [open,setOpen]=useState(false);
  const [selected,setSelected]=useState('');
  const [error,setError]=useState('');
  const [conversation,setConversation]=useState('');
  const listings=useGetListings({query:{queryKey:getGetListingsQueryKey(),enabled:open,refetchOnMount:'always',staleTime:0}});
  const share=useShareWishlistSale();
  const qc=useQueryClient();
  const matching=matchingWishlistListings(listings.data??[],sellerId,item);
  const send=()=>{
    if(!selected) {setError('Choose one of your matching listings first.');return;}
    setError('');
    share.mutate({memberId,data:{listingId:selected,kind:item.kind,itemId:item.id}},{
      onSuccess:result=>{setConversation(result.conversationId);void qc.invalidateQueries({queryKey:getGetChatConversationsQueryKey()});},
      onError:e=>setError(apiFailure(e).data?.error??'Could not send your listing. Please try again.'),
    });
  };
  if(!sellerId || sellerId===memberId) return null;
  return <div className="wishlist-sell-action">
    <button type="button" className="button-quiet" onClick={()=>{setSelected('');setError('');setConversation('');setOpen(true);}}>Sell this to them</button>
    <Dialog open={open} onOpenChange={value=>{if(!share.isPending)setOpen(value);}}>
      <DialogContent className="wishlist-sale-dialog">
        <DialogTitle className="story">Sell this to {memberName}</DialogTitle>
        <DialogDescription>{item.name} is on their wish list. Link your matching listing, or create a new one.</DialogDescription>
        {conversation ? <div role="status"><p>Your listing was sent privately to {memberName} in Messages. Their message notification settings apply.</p>
          <Link className="button-gold" href={`/messages/${conversation}`}>Open conversation</Link></div>
        : <>
          <h3>Link an existing Marketplace listing</h3>
          {listings.isLoading ? <p role="status">Loading your listings…</p> : listings.isError ? <p role="alert">Listings could not be loaded. <button onClick={()=>void listings.refetch()}>Try again</button></p>
            : matching.length ? <label>Choose your listing<select className="input-night" value={selected} onChange={e=>setSelected(e.target.value)}>
              <option value="">Choose a matching listing</option>{matching.map(l=><option key={l.id} value={l.id}>{l.bucketName} — ${l.price.toFixed(2)} — {l.condition}</option>)}
            </select></label> : <p>No matching, approved, in-stock listings were found in your Marketplace items.</p>}
          <button type="button" className="button-gold" disabled={!selected||share.isPending} onClick={send}>{share.isPending?'Sending…':'Send listing to member'}</button>
          {error&&<p role="alert" className="form-error">{error}</p>}
          <div className="wishlist-sale-new"><h3>Create a new listing</h3><p>The item will be pre-filled. Add condition, price and photos. Matching wishlist members are notified after owner approval, not while the listing is pending.</p>
            <Link className="button-quiet" href={wishlistSalePath(memberId,memberName,item)}>Create new listing</Link></div>
        </>}
      </DialogContent>
    </Dialog>
  </div>;
}
