import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import type { Listing, MarketplaceOrder } from '@workspace/api-client-react';
import { bundleIds, bundleRouteId, groupBySeller, toggleBundle, validBundle } from './marketplaceBundle';
import { sellerMoneyLines } from './shippingPolicy';

const quoteMutate = vi.fn(), checkoutMutate = vi.fn();
vi.mock('@/components/MarketplaceOffers', () => ({ MakeBundleOfferButton: () => null }));
vi.mock('@workspace/api-client-react', () => ({
  useQuoteListingShipping: () => ({ mutate: quoteMutate, isPending: false }),
  useCheckoutListing: () => ({ mutate: checkoutMutate, isPending: false }),
  useGetListings: () => ({ data: listingsData.current }),
  getGetListingsQueryKey: () => ['/api/listings'],
}));
const listingsData: { current: Listing[] } = { current: [] };
import { MarketplaceCheckout } from '@/components/MarketplaceCheckout';

const L = (id: string, memberId = 's1', p: Partial<Listing> = {}) => ({ id, memberId, memberName: memberId, bucketId: 'b', bucketName: `Item ${id}`, type: 'sale', price: 10, condition: 'Good', notes: '', createdAt: '', status: 'listed', reviewStatus: 'approved', ...p }) as Listing;

describe('same-seller bundle selection', () => {
  it('groups eligible listings by seller, excluding own/trade/unapproved', () => {
    const g = groupBySeller([L('1'), L('2'), L('3', 's2'), L('4', 'me'), L('5', 'me'), L('6', 's1', { type: 'trade' }), L('7', 's1', { reviewStatus: 'pending' })], 'me');
    expect(g.map(x => x.sellerId)).toEqual(['s1']);
    expect(g[0].listings.map(l => l.id)).toEqual(['1', '2']);
  });
  it('selecting another seller starts a new bundle; removal works', () => {
    let s = toggleBundle([], L('1')); s = toggleBundle(s, L('2'));
    expect(validBundle(s)).toBe(true);
    s = toggleBundle(s, L('9', 's2'));
    expect(s.map(l => l.id)).toEqual(['9']);
    expect(toggleBundle(s, L('9', 's2'))).toEqual([]);
  });
  it('ids are sorted numbers and route id is the lowest', () => {
    const s = [L('12'), L('3'), L('7')];
    expect(bundleIds(s)).toEqual([3, 7, 12]);
    expect(bundleRouteId(s)).toBe(3);
  });
});

describe('bundle checkout', () => {
  it('sends all listingIds with the lowest id as route id on quote and checkout', () => {
    const items = [L('12'), L('3'), L('7')];
    quoteMutate.mockImplementation((_v, o) => o.onSuccess({ quoteToken: 't', itemCents: 2500, shippingCents: 900, grossCents: 3400, estimated: false, testRate: false, label: 'USPS', expiresAt: new Date(Date.now() + 60000).toISOString() }));
    render(<MarketplaceCheckout listing={items[0]} bundleListings={items} close={() => {}} />);
    const fill = (label: RegExp, v: string) => fireEvent.change(screen.getByLabelText(label), { target: { value: v } });
    fill(/Recipient/, 'A'); fill(/Street/, '1 Main'); fill(/^City/, 'X'); fill(/State/, 'CA'); fill(/ZIP/, '90210');
    fireEvent.submit(screen.getByTestId('input-delivery-zip').closest('form')!);
    expect(quoteMutate.mock.calls[0][0]).toEqual({ id: '3', data: { postalCode: '90210', country: 'US', listingIds: [3, 7, 12] } });
    expect(screen.getByTestId('shipping-review').textContent).toContain('$34.00');
    expect(screen.getByTestId('shipping-review').textContent).not.toMatch(/fee/i);
    fireEvent.click(screen.getByTestId('button-confirm-checkout'));
    expect(checkoutMutate.mock.calls[0][0]).toMatchObject({ id: '3', data: { quoteToken: 't', listingIds: [3, 7, 12] } });
  });
});

describe('seller bundle savings line', () => {
  it('is seller/admin only', () => {
    const o = { state: 'paid', bundleDiscountCents: 300, bundleItemCount: 3, actualPayoutCents: null } as unknown as MarketplaceOrder;
    expect(sellerMoneyLines(o, false)).toEqual([]);
    expect(sellerMoneyLines(o, true).map(l => l.testId)).toEqual(['bundle-savings']);
  });
});
