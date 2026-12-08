import { fireEvent, render, screen, cleanup } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ReleaseRequestDashboard, ReleaseRequest } from '@workspace/api-client-react';
import { ReleaseRequestProvider, RequestReleaseButton, ReleaseRequestsPage, DeclineRequestButton, startAttempt } from './ReleaseRequests';
import { upcomingReferenceReleases } from '@/lib/newReleaseReferences';

const mocks=vi.hoisted(()=>({
  dashboard:{isOwner:false,isShopper:false,offers:[],requests:[]} as ReleaseRequestDashboard,
  decline:vi.fn(),checkout:vi.fn(),save:vi.fn(),releases:[] as any[],
}));
vi.mock('@workspace/api-client-react',async importOriginal=>({
  ...await importOriginal<typeof import('@workspace/api-client-react')>(),
  useGetReleaseRequests:()=>({data:mocks.dashboard,isLoading:false,isError:false,refetch:vi.fn()}),
  useGetMyProfile:()=>({data:{id:'buyer'}}),
   useGetReleases:()=>({data:mocks.releases,isLoading:false}),
  useSaveReleaseRequestOffer:()=>({mutate:mocks.save,isPending:false}),
  useCheckoutReleaseRequest:()=>{mocks.checkout();return {mutate:vi.fn(),isPending:false};},
  useDeclineReleaseRequest:()=>({mutate:mocks.decline,isPending:false}),
}));
const wrap=(ui:React.ReactNode,client=new QueryClient({defaultOptions:{queries:{retry:false}}}))=>
  <QueryClientProvider client={client}><ReleaseRequestProvider memberId="buyer">{ui}</ReleaseRequestProvider></QueryClientProvider>;
beforeEach(()=>{
  mocks.dashboard={isOwner:false,isShopper:false,offers:[],requests:[]};
  mocks.releases=[];
  vi.clearAllMocks();
  sessionStorage.clear();
  window.history.replaceState(null,'','/release-requests');
});
afterEach(()=>{cleanup();vi.useRealTimers();});

it('shows Buy now for unpriced new releases in every category without inventing a price',()=>{
  const categories=['bucket','sippers','pins','loungefly','medallions','ears','ice-cream-buckets'] as const;
  render(wrap(<ReleaseRequestProvider memberId="buyer">{categories.map(category=>
    <RequestReleaseButton key={category} category={category} itemId={`new-${category}`} name={`New ${category}`} buyNow />
  )}</ReleaseRequestProvider>));
  for(const category of categories){
    const link=screen.getByRole('link',{name:`Buy now, New ${category}, awaiting owner pricing`});
    expect(link.getAttribute('href')).toBe(`/release-requests?category=${category}&item=new-${category}`);
    expect(link.textContent).toContain('Price pending');
  }
  expect(mocks.checkout).not.toHaveBeenCalled();
});

it('opens an active owner-set price instead of a seller listing',()=>{
  mocks.dashboard.offers=[{id:'offer-pin',version:'v1',category:'pins',itemId:'pin',title:'Pin',itemCents:3000,shippingCents:800,active:true}];
  render(wrap(<ReleaseRequestProvider memberId="buyer"><RequestReleaseButton category="pins" itemId="pin" name="Pin" buyNow /></ReleaseRequestProvider>));
  const link=screen.getByRole('link',{name:'Buy now, Pin, $30.00 plus calculated shipping'});
  expect(link.getAttribute('href')).toBe('/release-requests?offer=offer-pin');
  expect(link.textContent).toContain('Buy now · $30.00 + shipping');
});

it('shows Preorder only before the configured release date',()=>{
  vi.useFakeTimers({now:new Date('2026-11-26T12:00:00-05:00')});
  mocks.releases=[{id:'369',releaseDate:'2026-11-27'}];
  mocks.dashboard.offers=[{id:'figment-offer',version:'v2',category:'bucket',itemId:'369',title:'Figment Holiday Sweater',itemCents:6500,shippingCents:0,active:true}];
  render(wrap(<ReleaseRequestProvider memberId="buyer"><RequestReleaseButton category="bucket" itemId="369" name="Figment Holiday Sweater" releaseDate="2026-11-27" /></ReleaseRequestProvider>));
  expect(screen.getByRole('link',{name:'Preorder, Figment Holiday Sweater, $65.00 plus calculated shipping'}).textContent).toContain('Preorder');
});

it('switches Figment to Buy now when its release date has passed',()=>{
  vi.useFakeTimers({now:new Date('2026-11-28T12:00:00-05:00')});
  mocks.dashboard.offers=[{id:'figment-offer',version:'v2',category:'bucket',itemId:'369',title:'Figment Holiday Sweater',itemCents:6500,shippingCents:0,active:true}];
  render(wrap(<ReleaseRequestProvider memberId="buyer"><RequestReleaseButton category="bucket" itemId="369" name="Figment Holiday Sweater" releaseDate="2026-11-27" /></ReleaseRequestProvider>));
  const link=screen.getByRole('link',{name:'Buy now, Figment Holiday Sweater, $65.00 plus calculated shipping'});
  expect(link.textContent).toContain('Buy now · $65.00 + shipping');
  expect(screen.queryByRole('link',{name:/Preorder, Figment Holiday Sweater/})).toBeNull();
});

it('removes preorder copy from checkout after the release date',()=>{
  vi.useFakeTimers({now:new Date('2026-11-28T12:00:00-05:00')});
  mocks.dashboard.offers=[{id:'figment-offer',version:'v2',category:'bucket',itemId:'369',title:'Figment Holiday Sweater',itemCents:6500,shippingCents:0,active:true}];
  window.history.replaceState(null,'','/release-requests?offer=figment-offer');
  render(wrap(<ReleaseRequestsPage/>));
  expect(screen.queryByText(/Preorder: expected release/)).toBeNull();
  expect(screen.getByTestId('link-request-offer-figment-offer').textContent).toContain('Buy now');
});

it('marks a future-dated priced release as Preorder on checkout',()=>{
  vi.useFakeTimers({now:new Date('2026-11-26T12:00:00-05:00')});
  mocks.releases=[{id:'369',releaseDate:'2026-11-27'}];
  mocks.dashboard.offers=[{id:'figment-offer',version:'v2',category:'bucket',itemId:'369',title:'Figment Holiday Sweater',itemCents:6500,shippingCents:0,active:true}];
  window.history.replaceState(null,'','/release-requests?offer=figment-offer');
  render(wrap(<ReleaseRequestsPage/>));
  expect(screen.getByText(/Preorder: expected release November 27, 2026/)).toBeDefined();
  expect(screen.getByTestId('link-request-offer-figment-offer').textContent).toContain('Preorder');
});

it('does not expose a checkout or create a purchase while an owner price is missing',()=>{
  window.history.replaceState(null,'','/release-requests?category=pins&item=unpriced-pin');
  render(wrap(<ReleaseRequestsPage/>));
  expect(screen.getByTestId('text-price-pending').textContent).toContain('No order or payment has been created');
  expect(mocks.checkout).not.toHaveBeenCalled();
  expect(screen.queryByTestId('button-pay-request')).toBeNull();
});

it('requires calculated shipping for a new pin preorder even after accepting the terms',()=>{
  mocks.dashboard.offers=[{id:'priced-pin',version:'v1',category:'pins',itemId:'pin',title:'Pin',itemCents:3000,shippingCents:800,active:true}];
  window.history.replaceState(null,'','/release-requests?offer=priced-pin');
  render(wrap(<ReleaseRequestsPage/>));
  fireEvent.click(screen.getByTestId('checkbox-request-terms'));
  const pay=screen.getByTestId('button-pay-request') as HTMLButtonElement;
  expect(pay.disabled).toBe(true);
  expect(pay.textContent).toBe('Calculate shipping to continue');
  expect(screen.getByTestId('text-request-total').textContent).toBe('$30.00');
  expect(screen.getByTestId('button-calculate-rr-shipping')).toBeDefined();
  expect(screen.queryByText(/sourcing is not guaranteed/i)).toBeNull();
  expect(screen.queryByText(/Release quantities are limited/i)).toBeNull();
  expect(screen.queryByText(/automatic seven-day refund/i)).toBeNull();
  expect(screen.getByTestId('checkbox-request-terms').parentElement?.textContent).toContain('owner can cancel and issue a full refund');
});

it('preserves a legacy checkout’s saved shipping instead of silently recalculating it',()=>{
  const offer={id:'legacy-pin',version:'v1',category:'pins' as const,itemId:'pin',title:'Pin',itemCents:3000,shippingCents:0,active:true};
  const attempt=startAttempt('buyer',offer);
  mocks.dashboard.offers=[offer];
  mocks.dashboard.requests=[{id:attempt.requestId,title:'Pin',category:'pins',itemId:'pin',state:'checkout',itemCents:3000,shippingCents:800,grossCents:3800,
    isMine:true,createdAt:'2026-11-12T12:00:00Z',paidAt:null,expiresAt:null,orderId:null,sellerName:null}];
  window.history.replaceState(null,'','/release-requests?offer=legacy-pin');
  render(wrap(<ReleaseRequestsPage/>));
  expect(screen.getByTestId('text-request-total').textContent).toBe('$38.00');
  expect(screen.queryByTestId('button-calculate-rr-shipping')).toBeNull();
  fireEvent.click(screen.getByTestId('checkbox-request-terms'));
  expect((screen.getByTestId('button-pay-request') as HTMLButtonElement).disabled).toBe(false);
});

it('preselects the exact release for owner pricing without automatically saving a price',()=>{
  const item=upcomingReferenceReleases().find(item=>item.category==='pins')!;
  expect(item).toBeDefined();
  mocks.dashboard.isOwner=true;
  window.history.replaceState(null,'',`/release-requests?category=${item.category}&item=${item.id}`);
  render(wrap(<ReleaseRequestsPage/>));
  const form=screen.getByTestId('form-owner-offer');
  expect((form.querySelector('select') as HTMLSelectElement).value).toBe(`${item.category}:${item.id}`);
  expect(mocks.save).not.toHaveBeenCalled();
  expect(mocks.checkout).not.toHaveBeenCalled();
  expect(screen.queryByTestId('input-offer-shipping')).toBeNull();
  fireEvent.change(screen.getByTestId('input-offer-item'),{target:{value:'55'}});
  expect(screen.getByTestId('text-offer-total').textContent).toBe('$55.00 + calculated shipping');
  fireEvent.submit(form);
  expect(mocks.save.mock.calls[0][0].data).toEqual({category:item.category,itemId:item.id,itemCents:5500,shippingCents:0,active:true});
});

it('updates only the declined request after a shopper dismisses it',()=>{
  const request={id:'request-a',title:'Test release',state:'open'} as ReleaseRequest;
  const other={...request,id:'request-b'};
  const client=new QueryClient();
  client.setQueryData(['/api/collectors/release-requests'],{...mocks.dashboard,requests:[request,other]});
  mocks.decline.mockImplementation((_input,options)=>options.onSuccess());
  render(wrap(<DeclineRequestButton r={request}/>,client));
  fireEvent.click(screen.getByRole('button',{name:'Decline request'}));
  expect(mocks.decline.mock.calls[0][0]).toEqual({id:'request-a'});
  const state=client.getQueryData<ReleaseRequestDashboard>(['/api/collectors/release-requests'])!;
  expect(state.requests[0].declined).toBe(true);
  expect(state.requests[1].declined).toBeUndefined();
});
