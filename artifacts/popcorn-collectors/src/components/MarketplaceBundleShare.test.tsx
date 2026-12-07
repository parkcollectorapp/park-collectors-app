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
    const token = `bundle-31.${'x'.repeat(43)}`;
    const json = (body: unknown) => new Response(JSON.stringify(body), {
      status: 200, headers: { 'Content-Type': 'application/json' },
    });
    const fetcher = vi.fn((_url, init?: RequestInit) => init?.method === 'POST'
      ? Promise.resolve(json({ id: 31, token }))
      : Promise.resolve(json([])));
    vi.stubGlobal('fetch', fetcher);
    mount(<MarketplaceBundleShare listings={[listing('3'), listing('8')]} meId="seller-1" />);
    fireEvent.click(screen.getByTestId('checkbox-seller-bundle-3'));
    fireEvent.click(screen.getByTestId('checkbox-seller-bundle-8'));
    fireEvent.change(screen.getByTestId('input-bundle-price-3'), { target: { value: '12.50' } });
    fireEvent.change(screen.getByTestId('input-bundle-price-8'), { target: { value: '10.25' } });
    fireEvent.click(screen.getByTestId('button-share-marketplace-bundle'));
    await waitFor(() => expect(fetcher.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(true));
    const request = fetcher.mock.calls.find(([, init]) => init?.method === 'POST')?.[1] as RequestInit;
    expect(JSON.parse(String(request.body))).toEqual({ items: [
      { listingId: 3, priceCents: 1250 }, { listingId: 8, priceCents: 1025 },
    ] });
    fireEvent.click(screen.getByTestId('button-share-created-marketplace-bundle'));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(`https://buckets.herewegovacations.com/listings?bundle=${token}`));
    expect(screen.getByRole('status').textContent).toContain('Bundle link copied');
  });

  it('keeps a buyer-requested bundle saved and lets the seller revise its prices', async () => {
    const token = `bundle-32.${'x'.repeat(43)}`;
    let saved = {
      id: 32, token, status: 'changes_requested', buyerNote: 'Please lower the second item.',
      version: 2, items: [{ listingId: 3, priceCents: 1250 }, { listingId: 8, priceCents: 1025 }],
      createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z',
    };
    const json = (body: unknown) => new Response(JSON.stringify(body), {
      status: 200, headers: { 'Content-Type': 'application/json' },
    });
    const fetcher = vi.fn((_url, init?: RequestInit) => {
      if (init?.method === 'PATCH') {
        saved = { ...saved, status: 'pending', buyerNote: '', version: 3, items: JSON.parse(String(init.body)).items };
        return Promise.resolve(json(saved));
      }
      return Promise.resolve(json([saved]));
    });
    vi.stubGlobal('fetch', fetcher);
    mount(<MarketplaceBundleShare listings={[listing('3'), listing('8')]} meId="seller-1" />);

    await screen.findByTestId('card-saved-bundle-32');
    fireEvent.click(screen.getByTestId('button-revise-saved-bundle-32'));
    fireEvent.change(screen.getByTestId('input-revised-bundle-price-32-8'), { target: { value: '9.50' } });
    fireEvent.click(screen.getByTestId('button-save-revised-bundle-32'));

    await waitFor(() => expect(screen.getByTestId('card-saved-bundle-32').textContent).toContain('Waiting for buyer review'));
    const patchCall = fetcher.mock.calls.find(([, init]) => init?.method === 'PATCH');
    expect(JSON.parse(String(patchCall?.[1]?.body))).toEqual({
      version: 2,
      items: [{ listingId: 3, priceCents: 1250 }, { listingId: 8, priceCents: 950 }],
    });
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

  it('requires buyer approval before checkout and records a change request', async () => {
    const token = `bundle-45.${'x'.repeat(43)}`;
    let status = 'pending';
    let buyerNote = '';
    const json = (body: unknown) => new Response(JSON.stringify(body), {
      status: 200, headers: { 'Content-Type': 'application/json' },
    });
    const fetcher = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/decision') && init?.method === 'POST') {
        const body = JSON.parse(String(init.body)) as { action: string; note?: string };
        status = body.action === 'approve' ? 'approved' : 'changes_requested';
        buyerNote = body.note ?? '';
      }
      return Promise.resolve(json({
        sellerName: 'Seller', items: [{ listingId: 3, priceCents: 1250 }, { listingId: 8, priceCents: 1025 }],
        status, buyerNote, version: status === 'pending' ? 1 : 2,
      }));
    });
    vi.stubGlobal('fetch', fetcher);
    mount(<SharedMarketplaceBundle listings={[listing('3'), listing('8')]} token={token} guest />);

    await screen.findByTestId('button-request-bundle-changes');
    expect(screen.queryByTestId('button-checkout-shared-bundle')).toBeNull();
    fireEvent.click(screen.getByTestId('button-request-bundle-changes'));
    fireEvent.change(screen.getByTestId('input-bundle-request-note'), { target: { value: 'Could you lower the second item?' } });
    fireEvent.click(screen.getByTestId('button-send-bundle-change-request'));

    await waitFor(() => expect(screen.getByTestId('status-bundle-changes-requested')).toBeTruthy());
    expect(fetcher.mock.calls.some(([url]) => String(url).endsWith('/decision'))).toBe(true);
    expect(screen.queryByTestId('button-checkout-shared-bundle')).toBeNull();
  });

  it('does not enable a bundle containing an item that is no longer listed', () => {
    mount(<SharedMarketplaceBundle listings={[listing('3'), listing('8', { status: 'sold' })]} ids={[3, 8]} guest />);
    expect(screen.getByTestId('status-shared-bundle-unavailable')).toBeTruthy();
    expect(screen.queryByTestId('button-checkout-shared-bundle')).toBeNull();
  });
});
