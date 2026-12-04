import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Listing } from '@workspace/api-client-react';
import { MarketplaceCheckout } from './MarketplaceCheckout';

const calls = vi.hoisted(() => ({ pay: vi.fn(), rate: vi.fn() }));
vi.mock('./MarketplaceOffers', () => ({ MakeBundleOfferButton: () => null }));
vi.mock('@workspace/api-client-react', () => ({
  useGetListings: () => ({data:[]}),
  getGetListingsQueryKey: () => ['/api/collectors/listings'],
  useCheckoutListing: () => ({ isPending: false, mutate: calls.pay }),
  useQuoteListingShipping: () => ({ isPending: false, mutate: calls.rate }),
}));
vi.mock('./CollectorProfileGate', () => ({ apiFailure: () => ({ data: {} }) }));
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });
const listing = { id:'1', bucketName:'Fixture bucket', price:60 } as Listing;
describe('marketplace checkout shipping review', () => {
  it('shows only buyer item, estimated shipping and total, binds address to checkout, and invalidates changed ZIP', () => {
    calls.rate.mockImplementation((_variables, options) => options.onSuccess({
      quoteToken:'signed-fixture', itemCents:6000, shippingCents:3295, grossCents:9295,
      estimated:true, label:'Estimated shipping · weight/distance band 4', expiresAt:new Date(Date.now()+60_000).toISOString(),
    }));
    render(<MarketplaceCheckout listing={listing} close={() => {}} />);
    for (const [label, value] of [
      ['Recipient name','Fixture'],['Street address','1 Test St'],['City','Beverly Hills'],
      ['State (two-letter code)','CA'],['Delivery ZIP / postal code','90210'],
    ]) fireEvent.change(screen.getByLabelText(label), { target:{ value } });
    fireEvent.submit(screen.getByRole('button', { name:'Calculate shipping' }).closest('form')!);
    expect(calls.rate.mock.calls[0][0]).toEqual({ id:'1', data:{ postalCode:'90210', country:'US' } });
    expect(screen.getByText('Shipping (estimated)')).toBeTruthy();
    expect(screen.getByText('$60.00')).toBeTruthy();
    expect(screen.getByText('$32.95')).toBeTruthy();
    expect(screen.getByText('$92.95')).toBeTruthy();
    expect(screen.queryByText(/platform fee|processing fee|seller net/i)).toBeNull();
    fireEvent.click(screen.getByTestId('button-confirm-checkout'));
    expect(calls.pay.mock.calls[0][0]).toMatchObject({ id:'1', data:{ quoteToken:'signed-fixture', address:{ postalCode:'90210', line1:'1 Test St', country:'US' } } });
    fireEvent.change(screen.getByLabelText('Delivery ZIP / postal code'), { target:{ value:'10001' } });
    expect(screen.queryByTestId('shipping-review')).toBeNull();
    expect(screen.queryByTestId('button-confirm-checkout')).toBeNull();
  });
  it('clearly labels EasyPost sandbox rates instead of presenting them as live postage', () => {
    calls.rate.mockImplementation((_variables, options) => options.onSuccess({
      quoteToken:'signed-test-fixture', itemCents:6000, shippingCents:2192, grossCents:8192,
      estimated:false, testRate:true, label:'EasyPost test rate · Fixture Ground',
      expiresAt:new Date(Date.now()+60_000).toISOString(),
    }));
    render(<MarketplaceCheckout listing={listing} close={() => {}} />);
    fireEvent.submit(screen.getByRole('button', { name:'Calculate shipping' }).closest('form')!);
    expect(screen.getByText(/sandbox rate for testing only, not a live postage quote/)).toBeTruthy();
    expect(screen.getByText('$21.92')).toBeTruthy();
    expect(screen.queryByText('Shipping (estimated)')).toBeNull();
  });

  it('places optional bundle suggestions after the shipping and payment controls', () => {
    calls.rate.mockImplementation((_variables, options) => options.onSuccess({
      quoteToken:'signed-fixture', itemCents:6000, shippingCents:1500, grossCents:7500,
      estimated:true, label:'Estimated shipping', expiresAt:new Date(Date.now()+60_000).toISOString(),
    }));
    const primary = {
      ...listing, id: '1', memberId: 'seller-1', memberName: 'Seller',
      type: 'sale', status: 'listed', reviewStatus: 'approved', quantityAvailable: 1,
    } as Listing;
    const extra = {
      ...primary, id: '2', bucketName: 'Second item',
    } as Listing;
    render(<MarketplaceCheckout listing={primary} close={() => {}} marketplaceListings={[primary, extra]} />);

    fireEvent.submit(screen.getByRole('button', { name: 'Calculate shipping' }).closest('form')!);
    const paymentButton = screen.getByTestId('button-confirm-checkout');
    const bundleSuggestions = screen.getByTestId('section-cross-sell');
    expect(paymentButton.compareDocumentPosition(bundleSuggestions) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('refuses a replacement asking-price quote when an accepted bundle offer changed', () => {
    calls.rate.mockImplementation((_variables, options) => options.onSuccess({
      quoteToken:'replacement',itemCents:12000,shippingCents:1500,grossCents:13500,
      expiresAt:new Date(Date.now()+60_000).toISOString(),
    }));
    const first={...listing,id:'1',memberId:'seller',quantityAvailable:2} as Listing;
    const second={...first,id:'2'} as Listing;
    render(<MarketplaceCheckout listing={first} bundleListings={[first,second]} acceptedBundleOfferCents={9000} close={()=>{}} />);
    fireEvent.submit(screen.getByRole('button',{name:'Calculate shipping'}).closest('form')!);
    expect(screen.getByRole('alert').textContent).toContain('Close checkout and review Offers');
    expect(screen.queryByTestId('button-confirm-checkout')).toBeNull();
  });

  it('uses the public quote endpoint and checkout email for a guest buyer', async () => {
    const guestListing = { ...listing, type: 'sale', status: 'listed', reviewStatus: 'approved', quantityAvailable: 2 } as Listing;
    const quote = {
      quoteToken: 'guest-quote', itemCents: 6000, shippingCents: 1500, grossCents: 7500,
      estimated: true, label: 'Estimated shipping', expiresAt: new Date(Date.now() + 60_000).toISOString(),
    };
    const guestFetch = vi.fn().mockResolvedValue({ ok: true, json: async () => quote });
    vi.stubGlobal('fetch', guestFetch);
    render(<MarketplaceCheckout listing={guestListing} close={() => {}} guest marketplaceListings={[guestListing]} />);
    for (const [label, value] of [
      ['Email for receipt and order updates', 'guest@example.com'],
      ['Recipient name', 'Guest Buyer'], ['Street address', '1 Test St'], ['City', 'Beverly Hills'],
      ['State (two-letter code)', 'CA'], ['Delivery ZIP / postal code', '90210'],
    ]) fireEvent.change(screen.getByLabelText(label), { target: { value } });
    fireEvent.submit(screen.getByRole('button', { name: 'Calculate shipping' }).closest('form')!);
    await waitFor(() => expect(guestFetch).toHaveBeenCalledTimes(1));
    expect(guestFetch.mock.calls[0][0]).toBe('/api/marketplace/listings/1/shipping-quote');
    expect(JSON.parse(guestFetch.mock.calls[0][1].body as string)).toMatchObject({
      email: 'guest@example.com', postalCode: '90210', country: 'US',
    });
    expect(screen.getByText('Shipping is calculated before you pay.')).toBeTruthy();
  });
});
