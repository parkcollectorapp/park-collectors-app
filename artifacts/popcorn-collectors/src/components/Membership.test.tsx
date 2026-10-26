import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MembershipCheck, FoundingBadge } from './Membership';

const fixture=vi.hoisted(()=>({
  location:'/',
  membership:{
    foundingMember:false,memberNumber:51,state:'pending_subscription',hasAccess:false,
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
function show() {
  return render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}>
    <MembershipCheck><p>Protected catalog content</p></MembershipCheck>
  </QueryClientProvider>);
}
describe('membership rendering never exposes catalog content before access is verified',()=>{
  beforeEach(()=>{
    window.history.replaceState(null,'','/');
    fixture.location='/';
    fixture.membership={foundingMember:false,memberNumber:51,state:'pending_subscription',hasAccess:false,
      checkoutAvailable:false,hasSubscription:false};
    fixture.verify.mockReset();
  });
  afterEach(cleanup);
  it('member 51 sees price and disabled opening-shortly state, not catalog',()=>{
    show();
    expect(screen.queryByText('Protected catalog content')).toBeNull();
    expect(screen.getByText('$4.99/month — cancel anytime')).toBeTruthy();
    expect(screen.getByTestId('button-start-subscription')).toHaveProperty('disabled',true);
  });
  it('active members and founders get catalog; founders get a badge',()=>{
    fixture.membership.hasAccess=true;fixture.membership.state='active';
    const view=show();
    expect(screen.getByText('Protected catalog content')).toBeTruthy();
    view.unmount();
    fixture.membership.foundingMember=true;fixture.membership.memberNumber=50;fixture.membership.state='founding';
    show();
    expect(screen.getByText('Protected catalog content')).toBeTruthy();
    render(<FoundingBadge show />);
    expect(screen.getByText('Founding Member')).toBeTruthy();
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
