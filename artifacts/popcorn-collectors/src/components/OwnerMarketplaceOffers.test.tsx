import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { AdminMarketplaceOffer } from '@workspace/api-client-react';
import { OwnerMarketplaceOffers } from './OwnerMarketplaceOffers';

const mocks = vi.hoisted(() => ({
  offers: [] as AdminMarketplaceOffer[],
  mutate: vi.fn(),
}));
vi.mock('@workspace/api-client-react', () => ({
  getGetAdminMarketplaceOffersQueryKey: () => ['/api/collectors/admin/marketplace/offers'],
  getGetMarketplaceOffersQueryKey: () => ['/api/collectors/marketplace/offers'],
  useGetAdminMarketplaceOffers: () => ({ data: mocks.offers, isLoading: false, isError: false, refetch: vi.fn() }),
  useCancelAdminMarketplaceOffer: () => ({ mutate: mocks.mutate, isPending: false, variables: undefined }),
}));

const offer = (over: Partial<AdminMarketplaceOffer> = {}): AdminMarketplaceOffer => ({
  id: 3, listingId: 4, title: 'Santa Mickey', sellerName: 'Seller', buyerName: 'Buyer',
  amountCents: 3000, askingPrice: 35, version: 2, available: true, ...over,
});
const view = () => render(<QueryClientProvider client={new QueryClient()}><OwnerMarketplaceOffers /></QueryClientProvider>);
afterEach(() => { cleanup(); mocks.mutate.mockReset(); mocks.offers = []; vi.restoreAllMocks(); });

describe('Owner accepted offer controls', () => {
  it('shows the bucket and accepted negotiated price', () => {
    mocks.offers = [offer()];
    view();
    expect(screen.getByText('Santa Mickey')).toBeTruthy();
    expect(screen.getByText(/Buyer offered \$30\.00 · asking \$35\.00/)).toBeTruthy();
  });

  it('cancels only the selected accepted offer and keeps the listing active', () => {
    mocks.offers = [offer()];
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    mocks.mutate.mockImplementation((_v, options) => options.onSuccess({ success: true, listingRemainsActive: true }));
    view();
    fireEvent.click(screen.getByTestId('button-cancel-owner-offer-3'));
    expect(mocks.mutate.mock.calls[0][0]).toEqual({ id: 3, data: { version: 2 } });
    expect(screen.getByTestId('owner-offer-notice').textContent).toContain('listing remains active at its asking price');
  });

  it('does nothing when the confirmation is declined', () => {
    mocks.offers = [offer()];
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    view();
    fireEvent.click(screen.getByTestId('button-cancel-owner-offer-3'));
    expect(mocks.mutate).not.toHaveBeenCalled();
  });
});
