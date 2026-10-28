import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MembershipTermsGate, MembershipTermsPage } from './MembershipTerms';
import { TERMS_VERSION, TERMS_DOCUMENTS } from '@workspace/api-zod/membership-terms';

const mocks = vi.hoisted(() => ({
  status: { isLoading: false, isError: false, data: { accepted: false, version: '2026-10-28-all-terms-v1',
    signature: null as string | null, acceptedAt: null as string | null,
    arbitrationOptOutDeadline: null as string | null, arbitrationOptedOutAt: null as string | null }, refetch: vi.fn() },
  signedIn: true, save: vi.fn(), optOut: vi.fn(), setQueryData: vi.fn(), invalidateQueries: vi.fn(),
}));
vi.mock('@clerk/react', () => ({ useUser: () => ({ isSignedIn: mocks.signedIn }) }));
vi.mock('@tanstack/react-query', () => ({ useQueryClient: () => mocks }));
vi.mock('@workspace/api-client-react', () => ({
  useGetMyTermsAgreement: () => mocks.status,
  getGetMyTermsAgreementQueryKey: () => ['my-terms'],
  getGetMyProfileQueryKey: () => ['my-profile'],
  useGetMyProfile: () => ({data: {id:'fixture'}}),
  useAcceptMembershipTerms: () => ({mutate: mocks.save, isPending: false}),
  useOptOutOfArbitration: () => ({mutate: mocks.optOut, isPending: false}),
}));
afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  mocks.signedIn = true;
  mocks.status.isLoading = false; mocks.status.isError = false;
  mocks.status.data = { accepted: false, version: TERMS_VERSION, signature: null, acceptedAt: null,
    arbitrationOptOutDeadline: null, arbitrationOptedOutAt: null };
});

describe('required agreements for all members', () => {
  it('blocks an existing member until all four checkboxes and a signature are supplied', () => {
    render(<MembershipTermsGate><p>Private catalog</p></MembershipTermsGate>);
    expect(screen.queryByText('Private catalog')).toBeNull();
    const boxes = screen.getAllByRole('checkbox');
    expect(boxes).toHaveLength(4);
    const arbitration = screen.getByRole('checkbox', {name:/I have read and agree to the Binding Arbitration Agreement/});
    expect(arbitration).toHaveProperty('checked', false);
    expect(screen.getByText('IMPORTANT: BINDING ARBITRATION & CLASS-ACTION WAIVER')).toBeTruthy();
    expect(screen.getByText('Binding Arbitration Agreement and Class Action Waiver', {selector:'summary'}).parentElement).toHaveProperty('open', true);
    const submit = screen.getByRole('button', {name:'Sign agreements & continue'});
    expect(submit).toHaveProperty('disabled', true);
    boxes.slice(0,3).forEach(box => fireEvent.click(box));
    fireEvent.change(screen.getByLabelText('Full name — electronic signature'), {target:{value:'Test Collector'}});
    expect(submit).toHaveProperty('disabled', true);
    fireEvent.click(boxes[3]);
    expect(submit).toHaveProperty('disabled', false);
    fireEvent.click(submit);
    expect(mocks.save).toHaveBeenCalledWith({data:{
      tradingPolicyAccepted:true, tradingPolicyVersion:TERMS_VERSION, tradingPolicySignature:'Test Collector',
      acceptedPolicyIds:TERMS_DOCUMENTS.map(doc => doc.id),
    }}, expect.any(Object));
    expect(screen.queryByText('Private catalog')).toBeNull();
  });
  it('shows errors instead of granting access, and unlocks only with confirmed acceptance', () => {
    mocks.save.mockImplementation((_data, callbacks) => callbacks.onError({data:{error:'Save failed'}}));
    const view = render(<MembershipTermsGate><p>Private catalog</p></MembershipTermsGate>);
    screen.getAllByRole('checkbox').forEach(box => fireEvent.click(box));
    fireEvent.change(screen.getByLabelText('Full name — electronic signature'), {target:{value:'Test Collector'}});
    fireEvent.click(screen.getByRole('button', {name:'Sign agreements & continue'}));
    expect(screen.getByRole('alert').textContent).toBe('Save failed');
    expect(screen.queryByText('Private catalog')).toBeNull();
    mocks.status.data.accepted = true;
    view.rerender(<MembershipTermsGate><p>Private catalog</p></MembershipTermsGate>);
    expect(screen.getByText('Private catalog')).toBeTruthy();
  });
  it('does not reveal protected content if checking acceptance fails', () => {
    mocks.status.isError = true;
    render(<MembershipTermsGate><p>Private catalog</p></MembershipTermsGate>);
    expect(screen.queryByText('Private catalog')).toBeNull();
    fireEvent.click(screen.getByRole('button', {name:'Try again'}));
    expect(mocks.status.refetch).toHaveBeenCalled();
  });
  it('publishes all policy documents and contact details without requiring sign-in', () => {
    mocks.signedIn = false;
    render(<MembershipTermsPage />);
    TERMS_DOCUMENTS.forEach(doc => expect(screen.getByText(doc.title, {selector:'summary'})).toBeTruthy());
    expect(screen.getByText('10263 Industrial Blvd. Covington GA 30014.')).toBeTruthy();
    expect(screen.getByRole('link', {name:'herewegotravel23@gmail.com'})).toHaveProperty('href','mailto:herewegotravel23@gmail.com');
  });
  it('lets a signed member record an explicit written opt-out within the deadline', () => {
    mocks.status.data = {...mocks.status.data, accepted:true, signature:'Test Collector',
      acceptedAt:new Date().toISOString(), arbitrationOptOutDeadline:new Date(Date.now()+86400000).toISOString()};
    render(<MembershipTermsPage />);
    const button = screen.getByRole('button', {name:'Record arbitration opt-out'});
    expect(button).toHaveProperty('disabled',true);
    fireEvent.click(screen.getByRole('checkbox', {name:/I elect to opt out/}));
    fireEvent.click(button);
    expect(mocks.optOut).toHaveBeenCalledWith({data:{confirm:true}},expect.any(Object));
  });
});
