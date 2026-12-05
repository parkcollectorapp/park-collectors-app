import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { MarketplaceOrder } from '@workspace/api-client-react';
import { ShippingLabelPanel, canPurchase, labelPhase, revisedNet, POSTAGE_COPY } from './ShippingLabelPanel';

const mutations = vi.hoisted(() => ({ quote: vi.fn(), buy: vi.fn() }));
vi.mock('@workspace/api-client-react', async importOriginal => ({
  ...await importOriginal<object>(),
  useQuoteOrderLabel: () => ({ isPending: false, mutate: mutations.quote }),
  useBuyOrderLabel: () => ({ isPending: false, mutate: mutations.buy }),
}));
const order: MarketplaceOrder = {
  id: 'fixture', buyerId: 'buyer', buyerName: 'Buyer', sellerId: 'seller', sellerName: 'Seller', bucketName: 'Fixture',
  state: 'paid', itemCents: 6000, shippingCents: 1500, grossCents: 7500, netCents: 6746, createdAt: '2026-10-28',
  carrier: null, trackingNumber: null, transferId: null, refundId: null, shippingDetails: null,
  manuallyArchived: false, manualArchivedAt: null,
};
const quote = {
  shipmentId: 'shp_fixture', rates: [{ id: 'rate_fixture', carrier: 'USPS', service: 'GroundAdvantage', cents: 1200, deliveryDays: 4 }],
  testMode: true, shippingCollectedCents: 1500, netBeforePostageCents: 6746,
  parcel: { weightOz: 64, length: 14, width: 12, height: 12 },
};
beforeEach(() => vi.clearAllMocks());

describe('shipping label helpers', () => {
  it('computes revised net and gates purchase', () => {
    expect(revisedNet(1895, 845)).toBe(1050);
    expect(canPurchase({ netBeforePostageCents: 1000 }, { cents: 1000 })).toBe(true);
    expect(canPurchase({ netBeforePostageCents: 1000 }, { cents: 1001 })).toBe(false);
    expect(canPurchase({ netBeforePostageCents: 1000 }, undefined)).toBe(false);
    expect(canPurchase(null, { cents: 1 })).toBe(false);
  });
  it('derives label phase without implying shipment', () => {
    expect(labelPhase({ state: 'paid', labelState: null, labelUrl: null })).toBe('available');
    expect(labelPhase({ state: 'paid', labelState: 'buying', labelUrl: null })).toBe('uncertain');
    expect(labelPhase({ state: 'paid', labelState: 'review', labelUrl: null })).toBe('uncertain');
    expect(labelPhase({ state: 'paid', labelState: 'purchased', labelUrl: 'https://x/l.pdf' })).toBe('purchased');
    expect(labelPhase({ state: 'shipped', labelState: null, labelUrl: null })).toBe('none');
  });
  it('explains postage billing', () => {
    expect(POSTAGE_COPY).toMatch(/EasyPost/);
    expect(POSTAGE_COPY).toMatch(/not charged/);
  });
});

describe('seller label purchase flow', () => {
  it('requires quote, service choice, review and explicit confirmation before purchase; exposes print and prefilled shipment afterwards', () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const tracking = vi.fn();
    const view = (value: MarketplaceOrder) => <QueryClientProvider client={qc}><ShippingLabelPanel order={value} isOwner={false} onUseTracking={tracking} /></QueryClientProvider>;
    const { rerender } = render(view(order));
    mutations.quote.mockImplementation((_input, callbacks) => callbacks.onSuccess(quote));
    mutations.buy.mockImplementation((_input, callbacks) => { callbacks.onSuccess(); callbacks.onSettled(); });
    fireEvent.click(screen.getByTestId('button-open-label-fixture'));
    for (const [key, value] of Object.entries({ name: 'Fixture Seller', line1: 'Test address', city: 'Atlanta', state: 'GA', postalCode: '30301' }))
      fireEvent.change(screen.getByTestId(`input-label-${key}-fixture`), { target: { value } });
    fireEvent.click(screen.getByTestId('button-label-quote-fixture'));
    expect(mutations.quote).toHaveBeenCalledOnce();
    expect(mutations.buy).not.toHaveBeenCalled();
    expect(screen.getByTestId('warning-label-test-fixture').textContent).toMatch(/NOT mailable/);
    fireEvent.click(screen.getByTestId('radio-rate-rate_fixture'));
    expect(screen.getByTestId('summary-label-fixture').textContent).toContain('$55.46');
    fireEvent.click(screen.getByTestId('button-label-review-fixture'));
    expect(mutations.buy).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('button-label-buy-fixture'));
    expect(mutations.buy.mock.calls[0][0]).toEqual({ id: 'fixture', data: { shipmentId: 'shp_fixture', rateId: 'rate_fixture' } });
    rerender(view({ ...order, labelState: 'purchased', labelUrl: 'https://example.invalid/fixture.pdf', carrier: 'USPS', trackingNumber: 'FIXTURE', postageCents: 1200, netCents: 5546 }));
    expect(screen.getByTestId('link-label-fixture').getAttribute('href')).toBe('https://example.invalid/fixture.pdf');
    fireEvent.click(screen.getByTestId('button-label-tracking-fixture'));
    expect(tracking).toHaveBeenCalledOnce();
  });
  it('rechecks uncertain purchases with the original shipment/rate, without creating a fresh shipment', () => {
    const qc = new QueryClient();
    render(<QueryClientProvider client={qc}><ShippingLabelPanel order={{ ...order, labelState: 'review', labelShipmentId: 'shp_fixture', labelRateId: 'rate_fixture' }} isOwner /></QueryClientProvider>);
    fireEvent.click(screen.getByTestId('button-label-status-fixture'));
    expect(mutations.buy.mock.calls[0][0]).toEqual({ id: 'fixture', data: { shipmentId: 'shp_fixture', rateId: 'rate_fixture' } });
    expect(mutations.quote).not.toHaveBeenCalled();
  });
});
