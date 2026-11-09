import { fireEvent, render, screen, cleanup } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Listing } from '@workspace/api-client-react';
const mocks=vi.hoisted(()=>({listings:[] as Listing[],mutate:vi.fn(),isError:false}));
vi.mock('@workspace/api-client-react',()=>({
  useGetListings:()=>({data:mocks.listings,isLoading:false,isError:mocks.isError,refetch:vi.fn()}),
  useShareWishlistSale:()=>({mutate:mocks.mutate,isPending:false}),
  getGetListingsQueryKey:()=>['/listings'],getGetChatConversationsQueryKey:()=>['/chats'],
}));
import { SellToWishlist,matchingWishlistListings,wishlistSalePath } from './SellToWishlist';
import { ChatMessageText } from './ChatMessageText';
const listing={id:'21',bucketId:'bucket',bucketName:'Mickey Ghost',memberId:'seller',memberName:'Seller',
  type:'sale',reviewStatus:'approved',status:'listed',price:25,condition:'New',quantityAvailable:2} as Listing;
const props={memberId:'buyer',memberName:'Alex',sellerId:'seller',item:{kind:'bucket' as const,id:'bucket',name:'Mickey Ghost'}};
afterEach(()=>{cleanup();mocks.mutate.mockReset();mocks.listings=[];mocks.isError=false;});
const view=()=>render(<QueryClientProvider client={new QueryClient()}><SellToWishlist {...props}/></QueryClientProvider>);
it('offers matching approved stock, sends privately and shows a working conversation link',()=>{
  mocks.listings=[listing];view();
  fireEvent.click(screen.getByText('Sell this to them'));
  fireEvent.change(screen.getByRole('combobox'),{target:{value:'21'}});
  fireEvent.click(screen.getByText('Send listing to member'));
  expect(mocks.mutate.mock.calls[0]![0]).toEqual({memberId:'buyer',data:{listingId:'21',kind:'bucket',itemId:'bucket'}});
  const options=mocks.mutate.mock.calls[0]![1];
  // React state updates from a mutation are flushed by firing the mock in an event.
  mocks.mutate.mockImplementation((_v,o)=>o.onSuccess({conversationId:'thread'}));
  fireEvent.click(screen.getByText('Send listing to member'));
  expect(screen.getByRole('link',{name:'Open conversation'}).getAttribute('href')).toBe('/messages/thread');
  expect(options.onError).toBeTypeOf('function');
});
it('prefills new listings when no approved stock exists and explains approval',()=>{
  view();fireEvent.click(screen.getByText('Sell this to them'));
  expect(screen.getByText(/No matching, approved/)).toBeTruthy();
  const path=screen.getByRole('link',{name:'Create new listing'}).getAttribute('href')!;
  expect(new URLSearchParams(path.split('?')[1]).get('bucketId')).toBe('bucket');
  expect(new URLSearchParams(path.split('?')[1]).get('wishFor')).toBe('buyer');
  expect(screen.getByText(/Matching wishlist members are notified after owner approval/)).toBeTruthy();
});
it('never offers another seller, wrong item, unapproved, sold, trade-only or out-of-stock listings',()=>{
  const invalid=[{memberId:'other'},{bucketId:'wrong'},{reviewStatus:'pending'},{status:'sold'},{quantityAvailable:0},{type:'trade'}];
  expect(matchingWishlistListings([listing,...invalid.map(v=>({...listing,...v}) as Listing)],'seller',props.item)).toEqual([listing]);
  expect(matchingWishlistListings([{...listing,referenceItemId:'pin',bucketId:''}],'seller',{kind:'reference',id:'pin',name:'Pin'})).toHaveLength(1);
});
it('does not sell to yourself and encodes reference identity without losing names',()=>{
  render(<QueryClientProvider client={new QueryClient()}><SellToWishlist {...props} sellerId="buyer"/></QueryClientProvider>);
  expect(screen.queryByText('Sell this to them')).toBeNull();
  const path=wishlistSalePath('buyer','Alex & Sam',{kind:'reference',id:'pin-1',name:'Pin'});
  const params=new URLSearchParams(path.split('?')[1]);
  expect(params.get('referenceItemId')).toBe('pin-1');expect(params.get('wishForName')).toBe('Alex & Sam');
});
it('shows API errors rather than claiming a message was sent',()=>{
  mocks.listings=[listing];mocks.mutate.mockImplementation((_v,o)=>o.onError({data:{error:'This wishlist is private.'}}));
  view();fireEvent.click(screen.getByText('Sell this to them'));
  fireEvent.change(screen.getByRole('combobox'),{target:{value:'21'}});fireEvent.click(screen.getByText('Send listing to member'));
  expect(screen.getByRole('alert').textContent).toBe('This wishlist is private.');
  expect(screen.queryByRole('link',{name:'Open conversation'})).toBeNull();
});
it('makes the shared listing clickable without turning arbitrary text into external links',()=>{
  render(<ChatMessageText text={'Buy here: /listings/21 <script>alert(1)</script> https://example.invalid'}/>);
  expect(screen.getByRole('link').getAttribute('href')).toBe('/listings/21');
  expect(document.querySelector('script')).toBeNull();
  expect(screen.getAllByRole('link')).toHaveLength(1);
});
