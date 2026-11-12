import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { MarketplaceOrder } from '@workspace/api-client-react';

const m = vi.hoisted(() => ({ mutate: vi.fn(), me: { id: 'buyer' } }));
vi.mock('@workspace/api-client-react', async importOriginal => ({
  ...await importOriginal<object>(),
  useActOnMarketplaceOrder: () => ({ isPending: false, mutate: m.mutate }),
  useQuoteOrderLabel: () => ({ isPending: false, mutate: vi.fn() }),
  useBuyOrderLabel: () => ({ isPending: false, mutate: vi.fn() }),
  useSubmitSellerReview: () => ({ isPending: false, mutate: vi.fn() }),
  useGetCancellationBalance: () => ({ isLoading: false, isError: false, data: undefined, refetch: vi.fn() }),
  useGetOrderTracking: () => ({ isLoading: false, isFetching: false, data: undefined, refetch: vi.fn() }),
  useGetMyProfile: () => ({ data: m.me }),
  useStartChatConversation: () => ({ isPending: false, mutateAsync: vi.fn() }),
}));
import { OrderCard } from './Marketplace';

const base = {
  id: 'o1', buyerId: 'buyer', buyerName: 'Buyer', sellerId: 'seller', sellerName: 'Seller', bucketName: 'Figment Bucket',
  state: 'paid', itemCents: 6000, shippingCents: 1500, grossCents: 7500, netCents: 6746, createdAt: '2026-01-01',
  carrier: null, trackingNumber: null, transferId: null, refundId: null, shippingDetails: null, shipBy: null, deliveryIssue: null,
} as unknown as MarketplaceOrder;
const o = (p: Record<string, unknown>) => ({ ...base, ...p }) as MarketplaceOrder;
const show = (order: MarketplaceOrder, meId: string, isOwner = false) => render(<QueryClientProvider client={new QueryClient()}><OrderCard order={order} meId={meId} isOwner={isOwner} /></QueryClientProvider>);
const openIssue = { category: 'damage', details: 'Lid cracked in transit.', reportedAt: '2026-01-05T00:00:00Z', resolvedAt: null, resolution: null };

beforeEach(() => { m.mutate.mockReset(); vi.spyOn(window, 'confirm').mockReturnValue(true); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('delivery decision', () => {
  it('buyer can accept a paid order only after both confirmations, without claiming delivery', () => {
    show(base, 'buyer');
    expect(screen.getByTestId('text-decision-intro-o1').textContent).toMatch(/actually received/);
    const btn = screen.getByTestId('button-receive-o1') as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    fireEvent.click(screen.getByTestId('check-satisfied-o1'));
    expect(btn.disabled).toBe(true);
    fireEvent.click(screen.getByTestId('check-irreversible-o1'));
    fireEvent.click(btn);
    expect(window.confirm).toHaveBeenCalled();
    expect(m.mutate.mock.calls[0][0]).toEqual({ id: 'o1', data: { action: 'receive' } });
    expect(screen.getByTestId('button-contact-seller-o1')).toBeTruthy();
  });
  it('delivered orders still let the buyer retry payout', () => {
    show(o({ state: 'delivered' }), 'buyer');
    fireEvent.click(screen.getByTestId('check-satisfied-o1'));
    fireEvent.click(screen.getByTestId('check-irreversible-o1'));
    fireEvent.click(screen.getByTestId('button-receive-o1'));
    expect(m.mutate.mock.calls[0][0].data.action).toBe('receive');
  });
  it('submits a problem report with category and details', () => {
    show(o({ state: 'shipped', labelState: 'review' }), 'buyer');
    fireEvent.click(screen.getByTestId('button-report-problem-o1'));
    fireEvent.click(screen.getByTestId('button-submit-issue-o1'));
    expect(m.mutate).not.toHaveBeenCalled();
    fireEvent.change(screen.getByTestId('select-issue-category-o1'), { target: { value: 'missing' } });
    fireEvent.change(screen.getByTestId('input-issue-details-o1'), { target: { value: '  Lid missing  ' } });
    fireEvent.click(screen.getByTestId('button-submit-issue-o1'));
    expect(m.mutate.mock.calls[0][0]).toEqual({ id: 'o1', data: { action: 'report_issue', issueCategory: 'missing', issueDetails: 'Lid missing' } });
  });
  it('unresolved issue holds accept and release but keeps contact and details visible', () => {
    const { unmount } = show(o({ state: 'delivered', deliveryIssue: openIssue }), 'buyer');
    expect(screen.queryByTestId('button-receive-o1')).toBeNull();
    expect(screen.getByTestId('text-issue-hold-o1')).toBeTruthy();
    expect(screen.getByTestId('button-contact-seller-o1')).toBeTruthy();
    expect(screen.getByTestId('text-issue-details-o1').textContent).toMatch(/Lid cracked/);
    unmount();
    m.me = { id: 'seller' };
    const s = show(o({ state: 'delivered', deliveryIssue: openIssue }), 'seller');
    expect(screen.getByTestId('text-issue-details-o1')).toBeTruthy();
    s.unmount();
    m.me = { id: 'admin' };
    show(o({ state: 'delivered', deliveryIssue: openIssue }), 'admin', true);
    expect(screen.queryByTestId('button-release-o1')).toBeNull();
    m.me = { id: 'buyer' };
  });
  it('owner resolves with required text, then release is available separately', () => {
    const { unmount } = show(o({ state: 'delivered', deliveryIssue: openIssue }), 'admin', true);
    fireEvent.click(screen.getByTestId('button-resolve-issue-o1'));
    expect(m.mutate).not.toHaveBeenCalled();
    fireEvent.change(screen.getByTestId('input-resolution-o1'), { target: { value: 'Seller sent replacement lid.' } });
    fireEvent.click(screen.getByTestId('button-resolve-issue-o1'));
    expect(m.mutate.mock.calls[0][0]).toEqual({ id: 'o1', data: { action: 'resolve_issue', issueDetails: 'Seller sent replacement lid.' } });
    unmount();
    show(o({ state: 'delivered', deliveryIssue: { ...openIssue, resolvedAt: '2026-01-06T00:00:00Z', resolution: 'Replaced' } }), 'admin', true);
    expect(screen.getByTestId('button-release-o1')).toBeTruthy();
    expect(screen.queryByTestId('form-resolve-o1')).toBeNull();
  });
  it('released order discloses the payout cannot be undone but still allows escalation', () => {
    show(o({ state: 'released' }), 'buyer');
    expect(screen.getByTestId('text-released-disclosure-o1')).toBeTruthy();
    expect(screen.getByTestId('button-report-problem-o1')).toBeTruthy();
    expect(screen.queryByTestId('button-receive-o1')).toBeNull();
  });
  it('makes clear an admin cannot recall a payout after it was sent', () => {
    show(o({ state: 'released', deliveryIssue: openIssue }), 'buyer');
    expect(screen.getByTestId('status-delivery-issue-o1').textContent).toMatch(/transfer cannot be undone/i);
    expect(screen.queryByTestId('text-issue-hold-o1')).toBeNull();
  });
});
