import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import type { Listing } from '@workspace/api-client-react';
import { checkoutRequest, crossSellCandidates, groupBySeller, maxQuantity, validateCheckoutLines } from './marketplaceBundle';
import { blankListingInput, listingToInput, normaliseListingInput } from './listingCategories';

const quoteMutate = vi.fn(), checkoutMutate = vi.fn();
const store: { listings: Listing[] } = { listings: [] };
vi.mock('@/components/MarketplaceOffers', () => ({ MakeBundleOfferButton: () => null }));
vi.mock('@workspace/api-client-react', () => ({
  useQuoteListingShipping: () => ({ mutate: quoteMutate, isPending: false }),
  useCheckoutListing: () => ({ mutate: checkoutMutate, isPending: false }),
  useGetListings: () => ({ data: store.listings }),
  getGetListingsQueryKey: () => ['/api/listings'],
}));
import { MarketplaceCheckout, CROSS_SELL_PROMPT } from '@/components/MarketplaceCheckout';

const L = (id: string, p: Partial<Listing> = {}) => ({ id, memberId: 's1', memberName: 'Seller', bucketId: 'b', bucketName: `Item ${id}`, type: 'sale', price: 10, condition: 'Good', notes: '', createdAt: '', status: 'listed', reviewStatus: 'approved', quantityAvailable: 5, bundleEligible: true, ...p }) as Listing;

beforeEach(() => { quoteMutate.mockReset(); checkoutMutate.mockReset(); });

describe('cross-sell candidates', () => {
  it('only same-seller eligible, in-stock, approved sale listings', () => {
    const all = [L('1'), L('2'), L('3', { memberId: 's2' }), L('4', { bundleEligible: false }), L('5', { quantityAvailable: 0 }), L('6', { type: 'trade' }), L('7', { reviewStatus: 'pending' }), L('8', { type: 'both' })];
    expect(crossSellCandidates(all, all[0], 'me').map(l => l.id)).toEqual(['2', '8']);
    expect(crossSellCandidates(all, all[3], 'me')).toEqual([]);
  });
  it('general builder excludes opted-out and out-of-stock', () => {
    const g = groupBySeller([L('1'), L('2', { bundleEligible: false }), L('3', { quantityAvailable: 0 }), L('4')], 'me');
    expect(g[0].listings.map(l => l.id)).toEqual(['1', '4']);
  });
});

describe('quantity rules and request', () => {
  it('bounds by stock, 20-unit cap and opt-out', () => {
    const a = { listing: L('1', { quantityAvailable: 30 }), quantity: 5 }, b = { listing: L('2'), quantity: 2 };
    expect(maxQuantity(a, [a, b])).toBe(18);
    expect(maxQuantity(b, [a, b])).toBe(5);
    expect(maxQuantity({ listing: L('3', { bundleEligible: false, quantityAvailable: 9 }), quantity: 1 }, [])).toBe(1);
  });
  it('validates', () => {
    expect(validateCheckoutLines([{ listing: L('1', { bundleEligible: false }), quantity: 2 }])).toMatch(/not eligible/);
    expect(validateCheckoutLines([{ listing: L('1', { bundleEligible: false }), quantity: 1 }, { listing: L('2'), quantity: 1 }])).toMatch(/not eligible/);
    expect(validateCheckoutLines([{ listing: L('1'), quantity: 6 }])).toMatch(/Only 5/);
    expect(validateCheckoutLines([{ listing: L('1'), quantity: 1 }])).toBe('');
  });
  it('builds listingIds and string-keyed quantities', () => {
    expect(checkoutRequest([{ listing: L('1'), quantity: 1 }])).toEqual({ routeId: '1', extra: {} });
    expect(checkoutRequest([{ listing: L('1'), quantity: 3 }])).toEqual({ routeId: '1', extra: { quantities: { '1': 3 } } });
    expect(checkoutRequest([{ listing: L('9'), quantity: 2 }, { listing: L('4'), quantity: 1 }])).toEqual({ routeId: '4', extra: { listingIds: [4, 9], quantities: { '9': 2, '4': 1 } } });
  });
});

describe('checkout modal', () => {
  it('shows prompt, adds to bundle, and sends matching ids/quantities', () => {
    store.listings = [L('1'), L('2', { photoUrls: ['/p.jpg'] }), L('3', { bundleEligible: false })];
    quoteMutate.mockImplementation((_v, o) => o.onSuccess({ quoteToken: 't', itemCents: 3000, shippingCents: 900, grossCents: 3900, estimated: false, testRate: false, label: 'USPS', expiresAt: new Date(Date.now() + 60000).toISOString() }));
    render(<MarketplaceCheckout listing={store.listings[0]} meId="me" close={() => {}} />);
    expect(screen.getByTestId('text-cross-sell-prompt').textContent).toBe(CROSS_SELL_PROMPT);
    expect(screen.queryByTestId('card-cross-sell-3')).toBeNull();
    fireEvent.click(screen.getByTestId('button-add-bundle-2'));
    fireEvent.change(screen.getByTestId('input-qty-1'), { target: { value: '2' } });
    const fill = (label: RegExp, v: string) => fireEvent.change(screen.getByLabelText(label), { target: { value: v } });
    fill(/Recipient/, 'A'); fill(/Street/, '1 Main'); fill(/^City/, 'X'); fill(/State/, 'CA'); fill(/ZIP/, '90210');
    fireEvent.submit(screen.getByTestId('input-delivery-zip').closest('form')!);
    expect(quoteMutate.mock.calls[0][0]).toEqual({ id: '1', data: { postalCode: '90210', country: 'US', listingIds: [1, 2], quantities: { '1': 2, '2': 1 } } });
    expect(screen.getByTestId('shipping-review').textContent).not.toMatch(/fee/i);
    fireEvent.change(screen.getByTestId('input-qty-1'), { target: { value: '3' } });
    expect(screen.queryByTestId('shipping-review')).toBeNull();
  });
  it('non-eligible primary gets no prompt and qty locked', () => {
    store.listings = [L('3', { bundleEligible: false }), L('2')];
    render(<MarketplaceCheckout listing={store.listings[0]} meId="me" close={() => {}} />);
    expect(screen.queryByTestId('section-cross-sell')).toBeNull();
    expect((screen.getByTestId('input-qty-3') as HTMLInputElement).disabled).toBe(true);
  });
});

describe('seller input serialization', () => {
  it('blank defaults, edit preserves version, duplicate drops it', () => {
    expect(blankListingInput()).toMatchObject({ quantityAvailable: 1, bundleEligible: true });
    expect(blankListingInput().inventoryVersion).toBeUndefined();
    const l = L('1', { quantityAvailable: 7, bundleEligible: false, inventoryVersion: 4, itemCount: 3, saleUnit: 'set', productCategory: 'pin', itemTitle: 'Pins' });
    expect(listingToInput(l, 'edit')).toMatchObject({ quantityAvailable: 7, bundleEligible: false, inventoryVersion: 4, itemCount: 3 });
    expect('inventoryVersion' in listingToInput(l, 'duplicate')).toBe(false);
    expect(normaliseListingInput({ ...blankListingInput('b'), quantityAvailable: 0, bundleEligible: undefined })).toMatchObject({ quantityAvailable: 1, bundleEligible: true });
  });
});

import { SELLER_BUNDLE_COPY, orderItemLine } from './marketplaceBundle';
describe('unit-based copy and order lines', () => {
  it('seller copy talks about units, not distinct listings', () => {
    expect(SELLER_BUNDLE_COPY).toMatch(/3 or more items \(units\)/);
    expect(SELLER_BUNDLE_COPY).toMatch(/one listing/);
  });
  it('order lines multiply unit price by quantity', () => {
    expect(orderItemLine({ listingId: 1, title: 'Pin', amountCents: 1250, quantity: 3 })).toBe('Pin · $12.50 each x 3 = $37.50');
    expect(orderItemLine({ listingId: 2, title: 'Cup', amountCents: 900 })).toBe('Cup · $9.00');
  });
});
