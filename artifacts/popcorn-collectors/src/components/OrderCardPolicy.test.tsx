import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { MarketplaceOrder } from '@workspace/api-client-react';

const balance = vi.hoisted(() => ({ value: { isLoading: false, isError: false, refetch: () => {}, data: { outstandingCents: 905, reservedCents: 300, fees: [{ orderId: 'f1', itemName: 'Figment Bucket', feeCents: 905, recoveredCents: 200, reservedCents: 300, createdAt: '2026-01-02T00:00:00Z' }] } } as Record<string, unknown> }));
vi.mock('@workspace/api-client-react', async importOriginal => ({
  ...await importOriginal<object>(),
  useActOnMarketplaceOrder: () => ({ isPending: false, mutate: vi.fn() }),
  useQuoteOrderLabel: () => ({ isPending: false, mutate: vi.fn() }),
  useBuyOrderLabel: () => ({ isPending: false, mutate: vi.fn() }),
  useSubmitSellerReview: () => ({ isPending: false, mutate: vi.fn() }),
  useGetCancellationBalance: () => balance.value,
  useGetOrderTracking: () => ({ isLoading: false, isFetching: false, data: undefined, refetch: vi.fn() }),
}));
import { OrderCard } from './Marketplace';
import { CancellationBalance } from './CancellationBalance';
afterEach(cleanup);

const base = {
  id: 'o1', buyerId: 'buyer', buyerName: 'Buyer', sellerId: 'seller', sellerName: 'Seller', bucketName: 'Figment Bucket',
  state: 'paid', itemCents: 6000, shippingCents: 1500, grossCents: 7500, netCents: 6746, createdAt: '2026-01-01',
  carrier: null, trackingNumber: null, transferId: null, refundId: null, shippingDetails: null, shipBy: null, cancellationReason: null,
} as unknown as MarketplaceOrder;
const o = (p: Record<string, unknown>) => ({ ...base, ...p }) as MarketplaceOrder;
const show = (order: MarketplaceOrder, meId: string, isOwner = false) => render(<QueryClientProvider client={new QueryClient()}><OrderCard order={order} meId={meId} isOwner={isOwner} /></QueryClientProvider>);

describe('OrderCard shipping policy', () => {
  it.each([['buyer',false],['seller',false],['owner',true]] as const)('shows tracking to %s', (member,owner) => {
    show(o({state:'shipped',carrier:'USPS',trackingNumber:'9400111122223333'}),member,owner);
    expect(screen.getByTestId('tracking-order-o1')).toBeTruthy();
    expect(screen.getByText('9400111122223333')).toBeTruthy();
    expect(screen.getByRole('button',{name:'Refresh tracking'})).toBeTruthy();
    expect(screen.queryByRole('link',{name:'Track package'})).toBeNull();
  });
  it('legacy order shows no deadline and keeps ship action', () => {
    show(base, 'seller');
    expect(screen.queryByTestId('text-ship-by-o1')).toBeNull();
    expect(screen.getByTestId('button-ship-o1')).toBeTruthy();
  });
  it('passed ship-by target keeps shipment controls and shows active order state', () => {
    show(o({ shipBy: '2020-01-01T00:00:00Z' }), 'seller');
    expect(screen.getByTestId('text-ship-by-o1').textContent).toMatch(/target passed; order remains active/);
    expect(screen.getByTestId('button-ship-o1')).toBeTruthy();
    expect(screen.getByTestId('status-cancellation-o1').textContent).toMatch(/remains active/);
  });
  it('keeps a legacy refund-review flag blocked until owner verification', () => {
    show(o({ shipBy: '2020-01-01T00:00:00Z', cancellationReason: 'shipping_deadline' }), 'seller');
    expect(screen.queryByTestId('button-ship-o1')).toBeNull();
    expect(screen.getByTestId('status-cancellation-o1').textContent).toMatch(/verify Stripe/);
  });
  it('cancellationError warns seller/admin without claiming refund, hidden from buyer', () => {
    const order = o({ state: 'refund_pending', cancellationReason: 'missed_ship_by', cancellationError: 'card_declined.', cancellationFeeCents: 0, actualPayoutCents: null });
    const { unmount } = show(order, 'seller');
    expect(screen.getByTestId('status-cancellation-error-o1').textContent).toMatch(/was not confirmed/);
    expect(screen.getByTestId('status-cancellation-o1').textContent).toMatch(/not been confirmed yet/);
    unmount();
    show(order, 'buyer');
    expect(screen.queryByTestId('status-cancellation-error-o1')).toBeNull();
  });
  it('buyer never sees seller cancellation fees or payout figures', () => {
    const order = o({ state: 'refunded', cancellationReason: 'missed_ship_by', cancellationFeeCents: 754, cancellationFeeRecoveredCents: 0, actualPayoutCents: 0, payoutDeductionCents: 6746 });
    const { unmount } = show(order, 'buyer');
    expect(document.body.textContent).not.toMatch(/Cancellation fee|payout|Seller net/i);
    unmount();
    show(order, 'seller');
    expect(screen.getByTestId('text-cancel-fee-o1').textContent).toContain('$7.54');
  });
  it('zero payout is not claimed released', () => {
    show(o({ state: 'delivered', actualPayoutCents: 0, payoutDeductionCents: 6746 }), 'seller', true);
    expect(screen.getByTestId('text-actual-payout-o1').textContent).toMatch(/not yet released/);
    expect(screen.getByTestId('text-payout-note-o1').textContent).toMatch(/will be fully applied/);
  });
});

describe('CancellationBalance', () => {
  it('renders outstanding including reserved and ledger', () => {
    render(<CancellationBalance />);
    expect(screen.getByTestId('text-outstanding').textContent).toContain('$9.05');
    expect(screen.getByTestId('row-cancel-fee-f1').textContent).toMatch(/recovered \$2\.00.*reserved \$3\.00/);
  });
  it('shows retry on error', () => {
    balance.value = { isLoading: false, isError: true, data: undefined, refetch: () => {} };
    render(<CancellationBalance />);
    expect(screen.getByText('Try again')).toBeTruthy();
  });
});
