import { describe, expect, it } from 'vitest';
import { availableActions, quote, validateListingMoney } from '@/lib/marketplaceMoney';
import { FEE_COPY, FUNDS_COPY, ListingMoney, OrdersPage } from './Marketplace';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Listing } from '@workspace/api-client-react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

describe('marketplace money', () => {
  it('removes the requested My Orders boilerplate and shows order folders', () => {
    const client = new QueryClient({ defaultOptions: { queries: { enabled: false, retry: false } } });
    const html = renderToStaticMarkup(<QueryClientProvider client={client}><OrdersPage meId="buyer" isOwner={false} /></QueryClientProvider>);
    expect(html).not.toContain(FUNDS_COPY);
    expect(html).not.toContain('Requested a new release or accepted a paid request?');
    expect(html).not.toContain('Open release requests');
    expect(html).not.toContain('Purchase confirmations, shipping details, and confirmed-delivery updates');
    expect(html).toContain('Current orders');
    expect(html).toContain('Past orders');
    expect(html).toContain('Cancelled orders');
    client.clear();
  });
  it.each([false, true])('keeps seller fee details off marketplace cards, isOwn=%s', isOwn => {
    const item = { id: 'privacy-test', type: 'sale', price: 60, status: 'listed', reviewStatus: 'approved', sellerZip: '30014' } as Listing;
    const html = renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}><ListingMoney item={item} isOwn={isOwn} /></QueryClientProvider>);
    expect(html).toContain('$60.00');
    expect(html).toContain('Calculated at checkout');
    expect(html).not.toMatch(/platform fee|processing|your net|seller net|2\.99|text-net/i);
    expect(FUNDS_COPY).not.toMatch(/fee|processing/i);
  });
  it('shows only the item price and confirmed ship-from ZIP in compact marketplace cards', () => {
    const item = { id: 'compact-location', type: 'sale', price: 60, sellerZip: '30301', status: 'listed', reviewStatus: 'approved' } as Listing;
    const html = renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}><ListingMoney item={item} isOwn={false} compact /></QueryClientProvider>);
    expect(html).toContain('$60.00');
    expect(html).toContain('Ships from ZIP 30301');
    expect(html).not.toContain('Calculated at checkout');
    expect(html).not.toContain('Unit price (each)');
  });
  it('shows the ship-from ZIP on a full marketplace listing detail', () => {
    const item = { id: 'detail-location', type: 'sale', price: 60, sellerZip: '30301', status: 'listed', reviewStatus: 'approved' } as Listing;
    const html = renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}><ListingMoney item={item} isOwn={false} showShippingOrigin /></QueryClientProvider>);
    expect(html).toContain('Ships from ZIP');
    expect(html).toContain('30301');
    expect(html).toContain('Calculated at checkout');
  });
  it('computes flat per-bucket and transaction processing with integer cent rounding', () => {
    expect(quote(19.99, 5.01)).toEqual({ itemCents: 1999, shippingCents: 501, grossCents: 2500, platformFeeCents: 500, processingFeeCents: 105, feeCents: 605, netCents: 1895 });
    expect(quote(10.1, 0).feeCents).toBe(560);
  });
  it('validates sale listings and leaves trades alone', () => {
    expect(validateListingMoney('trade', 0, undefined)).toBe('');
    expect(validateListingMoney('sale', 0, 0)).toMatch(/at least/);
    expect(validateListingMoney('both', 5, undefined)).toMatch(/shipping/);
    expect(validateListingMoney('sale', 999999.99, 0.01)).toMatch(/999,999.99/);
    expect(validateListingMoney('sale', 5, 0)).toMatch(/cover/);
    expect(validateListingMoney('sale', 6, 0)).toBe('');
  });
  it('uses the category fee copy', () => { expect(FEE_COPY).toContain('$1.00 per single Pin or Medallion'); expect(FEE_COPY).toContain('set of 4 Medallions'); expect(FEE_COPY).toContain('2.99% + $0.30'); expect(FEE_COPY).not.toContain('5%'); });
  it('previews lower single-item fees and flat set fees', () => {
    expect(quote(20, 5, { productCategory: 'pin' })).toMatchObject({ platformFeeCents: 100, processingFeeCents: 105, netCents: 2295 });
    expect(quote(20, 5, { productCategory: 'pin', saleUnit: 'set', itemCount: 3 })).toMatchObject({ platformFeeCents: 500, netCents: 1895 });
    expect(quote(20, 5, { productCategory: 'medallion', saleUnit: 'set', itemCount: 4 })).toMatchObject({ platformFeeCents: 500, netCents: 1895 });
    expect(validateListingMoney('sale', 2, 0, { productCategory: 'pin' })).toBe('');
    expect(validateListingMoney('sale', 2, 0, { productCategory: 'bucket' })).toMatch(/cover/);
  });
  it('gates actions by role and state', () => {
    const buyer = { isBuyer: true, isSeller: false, isOwner: false };
    const seller = { isBuyer: false, isSeller: true, isOwner: false };
    const owner = { isBuyer: false, isSeller: false, isOwner: true };
    expect(availableActions('paid', seller)).toEqual(['ship']);
    expect(availableActions('paid', buyer)).toEqual(['receive', 'report_issue']);
    expect(availableActions('shipped', buyer)).toEqual(['receive', 'report_issue']);
    expect(availableActions('delivered', buyer)).toEqual(['receive', 'report_issue']);
    expect(availableActions('released', buyer)).toEqual(['report_issue']);
    expect(availableActions('listed', seller)).toEqual(['cancel']);
    expect(availableActions('shipped', buyer, true)).toEqual([]);
    expect(availableActions('delivered', owner, true)).toEqual(['refund', 'resolve_issue']);
    expect(availableActions('shipped', owner)).toEqual(['confirm_delivery', 'refund']);
    expect(availableActions('delivered', owner)).toEqual(['release', 'refund']);
    expect(availableActions('released', owner)).toEqual([]);
    expect(availableActions('reserved', seller)).toEqual(['cancel']);
    expect(availableActions('listed', buyer)).toEqual(['verify', 'cancel']);
  });
});
