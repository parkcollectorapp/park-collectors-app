import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Listing } from '@workspace/api-client-react';
import { MarketplaceBundleShare } from './MarketplaceBundleShare';
import { parseSharedBundleIds, SharedMarketplaceBundle } from './SharedMarketplaceBundle';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const listing = (id: string, patch: Partial<Listing> = {}) => ({
  id, memberId: 'seller-1', memberName: 'Seller', bucketName: `Item ${id}`,
  itemTitle: `Item ${id}`, type: 'sale', price: 20, sellerZip: '30117',
  status: 'listed', reviewStatus: 'approved', quantityAvailable: 1,
  bundleEligible: true, photoUrls: [], createdAt: new Date().toISOString(),
  ...patch,
}) as Listing;

describe('seller bundle sharing', () => {
  it('copies a buyer link for selected approved listings from the same ship-from ZIP', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    render(<MarketplaceBundleShare listings={[listing('3'), listing('8')]} meId="seller-1" />);
    fireEvent.click(screen.getByTestId('checkbox-seller-bundle-3'));
    fireEvent.click(screen.getByTestId('checkbox-seller-bundle-8'));
    fireEvent.click(screen.getByTestId('button-share-marketplace-bundle'));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('https://buckets.herewegovacations.com/listings?bundle=3%2C8'));
    expect(screen.getByRole('status').textContent).toContain('Bundle link copied');
  });

  it('only offers listings that are available, approved, sale listings, and bundle eligible', () => {
    const items = [
      listing('1'),
      listing('2', { reviewStatus: 'pending' }),
      listing('3', { status: 'sold' }),
      listing('4', { type: 'trade' }),
      listing('5', { bundleEligible: false }),
      listing('6', { sellerZip: '00000' }),
    ];
    const { container } = render(<MarketplaceBundleShare listings={items} meId="seller-1" />);
    expect(container.querySelector('[data-testid="section-seller-bundle-link"]')).toBeNull();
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

  it('shows the selected items and current total before checkout', () => {
    render(<SharedMarketplaceBundle listings={[listing('3'), listing('8', { price: 15 })]} ids={[3, 8]} guest meId="buyer-1" />);
    expect(screen.getByTestId('list-shared-bundle-items').textContent).toContain('Item 3');
    expect(screen.getByTestId('list-shared-bundle-items').textContent).toContain('Item 8');
    expect(screen.getByTestId('text-shared-bundle-total').textContent).toBe('$35.00');
    expect(screen.getByTestId('button-checkout-shared-bundle')).toBeTruthy();
  });

  it('does not enable a bundle containing an item that is no longer listed', () => {
    render(<SharedMarketplaceBundle listings={[listing('3'), listing('8', { status: 'sold' })]} ids={[3, 8]} guest />);
    expect(screen.getByTestId('status-shared-bundle-unavailable')).toBeTruthy();
    expect(screen.queryByTestId('button-checkout-shared-bundle')).toBeNull();
  });
});
