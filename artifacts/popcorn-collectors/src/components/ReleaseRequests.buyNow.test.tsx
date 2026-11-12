import { fireEvent, render, screen, cleanup } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ReleaseRequestDashboard, ReleaseRequest } from '@workspace/api-client-react';
import { ReleaseRequestProvider, RequestReleaseButton, ReleaseRequestsPage, DeclineRequestButton } from './ReleaseRequests';
import { upcomingReferenceReleases } from '@/lib/newReleaseReferences';

const mocks=vi.hoisted(()=>({
  dashboard:{isOwner:false,isShopper:false,offers:[],requests:[]} as ReleaseRequestDashboard,
  decline:vi.fn(),checkout:vi.fn(),save:vi.fn(),
}));
vi.mock('@workspace/api-client-react',async importOriginal=>({
  ...await importOriginal<typeof import('@workspace/api-client-react')>(),
  useGetReleaseRequests:()=>({data:mocks.dashboard,isLoading:false,isError:false,refetch:vi.fn()}),
  useGetMyProfile:()=>({data:{id:'buyer'}}),
  useGetReleases:()=>({data:[],isLoading:false}),
  useSaveReleaseRequestOffer:()=>({mutate:mocks.save,isPending:false}),
  useCheckoutReleaseRequest:()=>{mocks.checkout();return {mutate:vi.fn(),isPending:false};},
  useDeclineReleaseRequest:()=>({mutate:mocks.decline,isPending:false}),
}));
const wrap=(ui:React.ReactNode,client=new QueryClient({defaultOptions:{queries:{retry:false}}}))=>
  <QueryClientProvider client={client}>{ui}</QueryClientProvider>;
beforeEach(()=>{
  mocks.dashboard={isOwner:false,isShopper:false,offers:[],requests:[]};
  vi.clearAllMocks();
  window.history.replaceState(null,'','/release-requests');
});
afterEach(cleanup);

it('shows Buy now for unpriced new releases in every category without inventing a price',()=>{
  const categories=['bucket','sippers','pins','loungefly','medallions','ears'] as const;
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
  const link=screen.getByRole('link',{name:'Buy now, Pin, $38.00 all-in'});
  expect(link.getAttribute('href')).toBe('/release-requests?offer=offer-pin');
  expect(link.textContent).toContain('Buy now · $38.00');
});

it('does not expose a checkout or create a purchase while an owner price is missing',()=>{
  window.history.replaceState(null,'','/release-requests?category=pins&item=unpriced-pin');
  render(wrap(<ReleaseRequestsPage/>));
  expect(screen.getByTestId('text-price-pending').textContent).toContain('No order or payment has been created');
  expect(mocks.checkout).not.toHaveBeenCalled();
  expect(screen.queryByTestId('button-pay-request')).toBeNull();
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
