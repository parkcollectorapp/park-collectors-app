import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MakeBundleOfferButton, MakeOfferButton, MarketplaceOffersPanel } from './MarketplaceOffers';
import type { Listing } from '@workspace/api-client-react';
import { MarketplaceBundle } from './MarketplaceBundle';

const state = vi.hoisted(()=>({
  me:'seller', offers:[] as any[], listings:[] as any[], create:vi.fn(), respond:vi.fn(),
}));
vi.mock('@workspace/api-client-react',async importOriginal=>({
  ...await importOriginal<typeof import('@workspace/api-client-react')>(),
  useGetMyProfile:()=>({data:{id:state.me}}),
  useGetMarketplaceOffers:()=>({data:state.offers,isLoading:false,isError:false,refetch:vi.fn()}),
  useGetListings:()=>({data:state.listings}),
  useCreateMarketplaceOffer:()=>({mutate:state.create,isPending:false}),
  useRespondMarketplaceOffer:()=>({mutate:state.respond,isPending:false}),
}));
const item={id:12,type:'sale',price:60,bucketName:'Test pin',status:'listed',reviewStatus:'approved'} as unknown as Listing;
const offer={id:5,listingId:12,buyerId:'buyer',sellerId:'seller',buyerName:'Buyer',sellerName:'Seller',
  title:'Test pin',amountCents:4500,status:'pending',proposerId:'buyer',version:3,available:true,bundleListingIds:[],bundleTitles:[]};
const mount=(ui:React.ReactNode)=>render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);
beforeEach(()=>{state.me='seller';state.offers=[{...offer}];state.listings=[{id:12,type:'sale',price:60,bucketName:'Test pin',status:'listed',reviewStatus:'approved'}];state.create.mockReset();state.respond.mockReset();});
afterEach(cleanup);

it('seller receives an alert and can accept the exact current offer version',()=>{
  mount(<MarketplaceOffersPanel />);
  expect(screen.getByTestId('text-offers-pending').textContent).toContain('1 awaiting');
  expect(screen.getByTestId('alert-offers').textContent).toContain('waiting for your response');
  fireEvent.click(screen.getByRole('button',{name:/^Accept/}));
  expect(state.respond.mock.calls[0][0]).toEqual({id:5,data:{version:3,action:'accept'}});
});
it('keeps declined offers out of active offers and in the archive',()=>{
  state.offers=[{...offer},{...offer,id:6,status:'declined'}];
  mount(<MarketplaceOffersPanel />);
  expect(screen.getByTestId('card-offer-5')).toBeTruthy();
  expect(screen.queryByTestId('card-offer-6')).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'View 1 archived'}));
  expect(screen.getByTestId('card-offer-6')).toBeTruthy();
  expect(screen.getByTestId('status-offer-6').textContent).toBe('Declined');
  expect(screen.queryByRole('button',{name:/^Accept/})).toBeNull();
});
it('seller can counter with an item-only dollar amount',()=>{
  mount(<MarketplaceOffersPanel />);
  fireEvent.click(screen.getByRole('button',{name:/Counter/}));
  const input=screen.getByTestId('input-counter-5-amount');
  fireEvent.change(input,{target:{value:'50.123'}});
  fireEvent.click(screen.getByRole('button',{name:'Send counteroffer'}));
  expect(state.respond).not.toHaveBeenCalled();
  fireEvent.change(input,{target:{value:'50.25'}});
  fireEvent.click(screen.getByRole('button',{name:'Send counteroffer'}));
  expect(state.respond.mock.calls[0][0]).toEqual({id:5,data:{version:3,action:'counter',amountCents:5025}});
});
it('bundle counteroffers keep individually entered item prices and submit their exact sum',()=>{
  state.listings=[
    {...item,id:12,memberId:'seller',memberName:'Seller',sellerZip:'30117'},
    {...item,id:13,bucketName:'Second pin',memberId:'seller',memberName:'Seller',sellerZip:'30117',price:40},
  ];
  state.offers=[{...offer,title:'Bundle offer · 2 items',amountCents:8500,
    bundleListingIds:[12,13],bundleTitles:['Test pin','Second pin']}];
  mount(<MarketplaceOffersPanel />);
  fireEvent.click(screen.getByRole('button',{name:/Counter/}));
  fireEvent.change(screen.getByTestId('input-bundle-counter-5-12'),{target:{value:'50.01'}});
  fireEvent.change(screen.getByTestId('input-bundle-counter-5-13'),{target:{value:'45.00'}});
  expect(screen.getByTestId('text-bundle-counter-total-5').textContent).toBe('$95.01');
  fireEvent.click(screen.getByRole('button',{name:'Send itemized counteroffer'}));
  expect(state.respond.mock.calls[0][0]).toEqual({id:5,data:{
    version:3,action:'counter',amountCents:9501,
    bundleItemPrices:[{listingId:12,amountCents:5001},{listingId:13,amountCents:4500}],
  }});
});
it('buyer sends a correctly scaled offer and cannot respond to their own proposal',()=>{
  state.me='buyer';
  mount(<><MakeOfferButton item={item} isOwn={false} /><MarketplaceOffersPanel /></>);
  expect(screen.queryByRole('button',{name:/^Accept/})).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'Make an offer'}));
  fireEvent.change(screen.getByTestId('input-offer-amount'),{target:{value:'42.50'}});
  fireEvent.click(screen.getByRole('button',{name:'Send offer'}));
  expect(state.create.mock.calls[0][0]).toEqual({data:{listingId:12,amountCents:4250}});
});
it('buyer sends one total offer for all selected bundle listings',()=>{
  const bundle=[
    {...item,id:'12',memberId:'seller',memberName:'Seller',sellerZip:'30117'},
    {...item,id:'13',bucketName:'Second pin',memberId:'seller',memberName:'Seller',sellerZip:'30117',price:40},
  ];
  mount(<MakeBundleOfferButton listings={bundle} />);
  fireEvent.click(screen.getByTestId('button-make-bundle-offer'));
  expect(screen.getByText(/Listed total \$100\.00/)).toBeTruthy();
  fireEvent.change(screen.getByTestId('input-bundle-offer-amount'),{target:{value:'85.50'}});
  fireEvent.click(screen.getByRole('button',{name:'Send bundle offer'}));
  expect(state.create.mock.calls[0][0]).toEqual({data:{listingId:12,listingIds:[12,13],amountCents:8550}});
});
it('shows the bundle offer action after selecting same-seller listings in the bundle builder',()=>{
  const bundle=[
    {...item,id:'12',memberId:'seller',memberName:'Seller',sellerZip:'30117'},
    {...item,id:'13',bucketName:'Second pin',memberId:'seller',memberName:'Seller',sellerZip:'30117',price:40},
  ];
  mount(<MarketplaceBundle listings={bundle} meId="buyer" />);
  fireEvent.click(screen.getByTestId('button-toggle-bundle'));
  fireEvent.click(screen.getByTestId('checkbox-bundle-12'));
  fireEvent.click(screen.getByTestId('checkbox-bundle-13'));
  expect(screen.getByTestId('button-make-bundle-offer')).toBeTruthy();
});
it('accepted buyer can open the existing shipping checkout, not a direct payment',async()=>{
  state.me='buyer';state.offers=[{...offer,status:'accepted'}];
  mount(<MarketplaceOffersPanel />);
  expect(screen.queryByTestId('card-offer-5')).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'View 1 archived'}));
  const button=screen.getAllByRole('button').find(b=>/shipping|checkout/i.test(b.textContent??''));
  expect(button).toBeTruthy();
  fireEvent.click(button!);
  expect(await screen.findByRole('heading',{name:'Delivery & shipping'})).toBeTruthy();
  expect(screen.getByText(/Shipping is calculated before you pay/)).toBeTruthy();
});
it('accepted bundle checkout keeps every included item and locks the agreed quantities',async()=>{
  state.me='buyer';
  state.listings=[
    {...item,id:'12',memberId:'seller',memberName:'Seller',sellerZip:'30117',quantityAvailable:3},
    {...item,id:'13',bucketName:'Second pin',memberId:'seller',memberName:'Seller',sellerZip:'30117',quantityAvailable:3},
  ];
  state.offers=[{...offer,status:'accepted',title:'Bundle offer · 2 items',
    bundleListingIds:[12,13],bundleTitles:['Test pin','Second pin'],amountCents:8500}];
  mount(<MarketplaceOffersPanel />);
  fireEvent.click(screen.getByRole('button',{name:'View 1 archived'}));
  expect(screen.getByTestId('text-offer-bundle-items-5').textContent).toContain('Test pin · Second pin');
  fireEvent.click(screen.getByTestId('button-offer-checkout-5'));
  expect(await screen.findByTestId('text-accepted-bundle-offer')).toBeTruthy();
  expect(screen.getByTestId('list-bundle-items').textContent).toContain('Second pin');
  expect((screen.getByTestId('input-qty-12') as HTMLInputElement).disabled).toBe(true);
  expect(screen.queryByTestId('button-remove-checkout-12')).toBeNull();
});
