import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AccountMembership, MembershipCheck, FoundingBadge } from './Membership';

const fixture=vi.hoisted(()=>({
  location:'/',
  membership:{
    lifetimeFree:false,
    freeAccessUntil:null as string | null,memberNumber:51,state:'pending_subscription',hasAccess:false,
    checkoutAvailable:false,hasSubscription:false,
  },
  verify:vi.fn(),
}));
vi.mock('wouter',async importOriginal=>({
  ...await importOriginal<typeof import('wouter')>(),
  useLocation:()=>[fixture.location,vi.fn()],
}));
vi.mock('@/hooks/use-membership',async importOriginal=>({
  ...await importOriginal<typeof import('@/hooks/use-membership')>(),
  useMyMembership:()=>({data:fixture.membership,isLoading:false,isError:false,refetch:vi.fn()}),
  useVerifyCheckout:()=>({mutate:fixture.verify,isError:false,isPending:false}),
  useStartCheckout:()=>({mutate:vi.fn(),isPending:false}),
  useOpenPortal:()=>({mutate:vi.fn(),isPending:false}),
}));
vi.mock('@/components/AccountReferrals',()=>({AccountReferrals:()=><div data-testid="panel-referrals" />}));
function show() {
  return render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}>
    <MembershipCheck><p>Protected catalog content</p></MembershipCheck>
  </QueryClientProvider>);
}
describe('membership rendering never exposes catalog content before access is verified',()=>{
  beforeEach(()=>{
    window.history.replaceState(null,'','/');
    fixture.location='/';
    fixture.membership={lifetimeFree:false,freeAccessUntil:null,memberNumber:51,state:'pending_subscription',hasAccess:false,
      checkoutAvailable:false,hasSubscription:false};
    fixture.verify.mockReset();
  });
  afterEach(cleanup);
  it('member 51 sees price and disabled opening-shortly state, not catalog',()=>{
    show();
    expect(screen.queryByText('Protected catalog content')).toBeNull();
    expect(screen.getByText('10-day free trial. A card is required now; your monthly charge starts after the trial.')).toBeTruthy();
    expect(screen.getByText('One payment for 12 months of full access.')).toBeTruthy();
    expect(screen.getByText('One payment for 36 months of full access.')).toBeTruthy();
    expect(screen.getByTestId('button-start-subscription')).toHaveProperty('disabled',true);
    expect(screen.getByTestId('button-start-annual')).toHaveProperty('disabled',true);
    expect(screen.getByTestId('button-start-three-year')).toHaveProperty('disabled',true);
  });
  it('subscription-required screen offers referrals without unlocking the catalog',()=>{
    show();
    expect(screen.getByTestId('panel-referrals')).toBeTruthy();
    expect(screen.getByTestId('button-start-subscription')).toBeTruthy();
    expect(screen.queryByText('Protected catalog content')).toBeNull();
  });
  it('active members and members in their free year get catalog',()=>{
    fixture.membership.hasAccess=true;fixture.membership.state='active';
    const view=show();
    expect(screen.getByText('Protected catalog content')).toBeTruthy();
    view.unmount();
    fixture.membership.freeAccessUntil='2027-03-01T12:00:00Z';fixture.membership.memberNumber=50;fixture.membership.state='free_year';
    show();
    expect(screen.getByText('Protected catalog content')).toBeTruthy();
    render(<FoundingBadge show />);
    expect(screen.getByText('Free year')).toBeTruthy();
  });
  it('account shows the free-year expiry and subsequent monthly price',()=>{
    fixture.membership.freeAccessUntil='2027-03-01T12:00:00Z';
    fixture.membership.state='free_year';fixture.membership.hasAccess=true;
    render(<AccountMembership />);
    expect(screen.getByText(/Free year ends Mar 1, 2027 — then \$4.99\/month/)).toBeTruthy();
    expect(screen.queryByTestId('button-start-subscription')).toBeNull();
  });
  it('expired free year shows subscription requirement, retaining data',()=>{
    fixture.membership.freeAccessUntil='2020-03-01T12:00:00Z';
    show();
    expect(screen.getByText(/Your free year has ended/)).toBeTruthy();
    expect(screen.queryByText('Protected catalog content')).toBeNull();
  });
  it('lifetime membership shows no expiry or subscription requirement',()=>{
    fixture.membership.lifetimeFree=true;
    fixture.membership.hasAccess=true;
    fixture.membership.state='active';
    render(<AccountMembership />);
    expect(screen.getByText('Lifetime free membership — no subscription required')).toBeTruthy();
    expect(screen.queryByText('Active monthly membership')).toBeNull();
    expect(screen.queryByTestId('button-start-subscription')).toBeNull();
  });
  it('paused access hides catalog, retains profile settings, and offers resubscribe',()=>{
    fixture.membership.state='paused';
    const view=show();
    expect(screen.queryByText('Protected catalog content')).toBeNull();
    expect(screen.getByText(/Your collection, wishlist, and profile are saved/)).toBeTruthy();
    view.unmount();fixture.location='/account';
    show();
    expect(screen.getByText('Protected catalog content')).toBeTruthy();
    expect(screen.getByText(/Your membership is paused/)).toBeTruthy();
  });
  it('a success URL alone cannot unlock catalog; verification must complete',()=>{
    window.history.replaceState(null,'','/?membership=success&session_id=cs_test_fixture');
    show();
    expect(screen.queryByText('Protected catalog content')).toBeNull();
    expect(fixture.verify).toHaveBeenCalledWith('cs_test_fixture',expect.any(Object));
  });
});
