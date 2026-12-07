import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import type { Listing } from '@workspace/api-client-react';
import { MarketplaceBundleShare } from './MarketplaceBundleShare';
import { parseSharedBundleIds, parseSharedBundleToken, SharedMarketplaceBundle } from './SharedMarketplaceBundle';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const mount = (ui: ReactNode) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
    {ui}
  </QueryClientProvider>,
);

const listing = (id: string, patch: Partial<Listing> = {}) => ({
  id, memberId: 'seller-1', memberName: 'Seller', bucketName: `Item ${id}`,
  itemTitle: `Item ${id}`, type: 'sale', price: 20, sellerZip: '30117',
  status: 'listed', reviewStatus: 'approved', quantityAvailable: 1,
  bundleEligible: true, photoUrls: [], createdAt: new Date().toISOString(),
  ...patch,
}) as Listing;

describe('seller bundle sharing', () => {
  it('creates a link with seller-set per-item prices and shares it', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const token = `payload.${'x'.repeat(43)}`;
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ token }), {
      status: 200, headers: { 'Content-Type': 'application/json' },
    }));
    vi.stubGlobal('fetch', fetcher);
    mount(<MarketplaceBundleShare listings={[listing('3'), listing('8')]} meId="seller-1" />);
    fireEvent.click(screen.getByTestId('checkbox-seller-bundle-3'));
    fireEvent.click(screen.getByTestId('checkbox-seller-bundle-8'));
    fireEvent.change(screen.getByTestId('input-bundle-price-3'), { target: { value: '12.50' } });
    fireEvent.change(screen.getByTestId('input-bundle-price-8'), { target: { value: '10.25' } });
    fireEvent.click(screen.getByTestId('button-share-marketplace-bundle'));
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
    const request = fetcher.mock.calls[0][1] as RequestInit;
    expect(JSON.parse(String(request.body))).toEqual({ items: [
      { listingId: 3, priceCents: 1250 }, { listingId: 8, priceCents: 1025 },
    ] });
    fireEvent.click(screen.getByTestId('button-share-created-marketplace-bundle'));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(`https://buckets.herewegovacations.com/listings?bundle=${token}`));
    expect(screen.getByRole('status').textContent).toContain('Bundle link copied');
  });

  it('explains the requirements when fewer than two eligible listings exist', () => {
    const items = [
      listing('1'),
      listing('2', { reviewStatus: 'pending' }),
      listing('3', { status: 'sold' }),
      listing('4', { type: 'trade' }),
      listing('5', { bundleEligible: false }),
      listing('6', { sellerZip: '00000' }),
    ];
    const { container } = mount(<MarketplaceBundleShare listings={items} meId="seller-1" />);
    expect(container.querySelector('[data-testid="section-seller-bundle-link"]')).toBeTruthy();
    expect(container.textContent).toContain('at least two approved, available sale listings');
    expect(screen.queryByTestId('checkbox-seller-bundle-1')).toBeNull();
  });
});

describe('shared buyer bundle links', () => {
  it('accepts only two to the allowed maximum of unique positive listing IDs', () => {
    expect(parseSharedBundleIds('3,8')).toEqual([3, 8]);
    expect(parseSharedBundleIds('3')).toBeNull();
    expect(parseSharedBundleIds('3,3')).toBeNull();
    expect(parseSharedBundleIds('3,0')).toBeNull();
    expect(parseSharedBundleIds('3, 8')).toBeNull();
  });

  it('recognizes signed seller bundle links', () => {
    const token = `payload.${'x'.repeat(43)}`;
    expect(parseSharedBundleToken(token)).toBe(token);
    expect(parseSharedBundleToken('3,8')).toBeNull();
    expect(parseSharedBundleToken(`payload.${'x'.repeat(42)}`)).toBeNull();
  });

  it('shows the selected items and current total before checkout', () => {
    mount(<SharedMarketplaceBundle listings={[listing('3'), listing('8', { price: 15 })]} ids={[3, 8]} guest meId="buyer-1" />);
    expect(screen.getByTestId('list-shared-bundle-items').textContent).toContain('Item 3');
    expect(screen.getByTestId('list-shared-bundle-items').textContent).toContain('Item 8');
    expect(screen.getByTestId('text-shared-bundle-total').textContent).toBe('$35.00');
    expect(screen.getByTestId('button-checkout-shared-bundle')).toBeTruthy();
  });

  it('loads and displays the seller prices attached to a signed bundle link', async () => {
    const token = `payload.${'x'.repeat(43)}`;
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      sellerName: 'Seller',
      items: [{ listingId: 3, priceCents: 1250 }, { listingId: 8, priceCents: 1025 }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } })));
    mount(<SharedMarketplaceBundle listings={[listing('3'), listing('8')]} token={token} guest />);
    await waitFor(() => expect(screen.getByTestId('text-shared-bundle-total').textContent).toBe('$22.75'));
    expect(screen.getByTestId('list-shared-bundle-items').textContent).toContain('$12.50');
    expect(screen.getByTestId('list-shared-bundle-items').textContent).toContain('$10.25');
  });

  it('does not enable a bundle containing an item that is no longer listed', () => {
    mount(<SharedMarketplaceBundle listings={[listing('3'), listing('8', { status: 'sold' })]} ids={[3, 8]} guest />);
    expect(screen.getByTestId('status-shared-bundle-unavailable')).toBeTruthy();
    expect(screen.queryByTestId('button-checkout-shared-bundle')).toBeNull();
  });
});
