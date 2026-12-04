import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Listing } from '@workspace/api-client-react';
import { ListingModeration } from './ListingModeration';
import { splitForShopper } from '@/lib/listingReview';

const mocks = vi.hoisted(() => ({
  data: [] as Listing[],
  mutate: vi.fn(),
}));
vi.mock('@workspace/api-client-react', () => ({
  getGetListingsQueryKey: () => ['/api/collectors/listings'],
  getGetMyShelfQueryKey: () => ['/api/collectors/shelf'],
  getGetAdminStatsQueryKey: () => ['/api/collectors/admin/stats'],
  useGetListings: () => ({ data: mocks.data, isLoading: false, isError: false, refetch: vi.fn() }),
  useReviewListing: () => ({ mutate: mocks.mutate, isPending: false, variables: undefined }),
}));
vi.mock('./ListingPhotos', () => ({ ListingPhotos: () => null }));

const listing = (over: Partial<Listing>): Listing => ({
  id: 'l1', bucketId: '311', bucketName: 'Mickey Elf', memberId: 'seller', memberName: 'Rosalind Pike',
  type: 'sale', status: 'listed', price: 42.5, condition: 'Lid scuff', notes: 'Box included',
  createdAt: '2026-10-27T12:00:00Z', reviewStatus: 'pending', reviewNote: '', reviewVersion: 3,
  photoSource: 'upload', photoIds: ['photo-id'], photoUrls: ['/api/collectors/listing-photos/photo-id'], ...over,
});
const view = () => render(<QueryClientProvider client={new QueryClient()}><ListingModeration /></QueryClientProvider>);
afterEach(() => { cleanup(); mocks.mutate.mockReset(); mocks.data = []; });

describe('Owner listing moderation', () => {
  it('keeps rejected listings read-only until the seller resubmits', () => {
    mocks.data = [listing({ reviewStatus: 'rejected', reviewNote: 'Add a lid photo' })];
    view();
    fireEvent.click(screen.getByTestId('tab-listings-rejected'));
    expect(screen.getByText('Previous note: Add a lid photo')).toBeTruthy();
    expect(screen.queryByTestId('button-approve-listing-l1')).toBeNull();
    expect(screen.queryByTestId('button-reject-listing-l1')).toBeNull();
  });
  it('announces successful review outside the queue card', () => {
    mocks.data = [listing({})];
    mocks.mutate.mockImplementation((_v, o) => o.onSuccess());
    view();
    fireEvent.click(screen.getByTestId('button-approve-listing-l1'));
    expect(screen.getByTestId('status-listing-review-feedback').textContent).toMatch(/Approved/);
  });
  it('approves with the listing review version', () => {
    mocks.data = [listing({}), listing({ id: 'ok', reviewStatus: 'approved' })];
    view();
    expect(screen.getByTestId('text-review-seller-l1').textContent).toBe('Rosalind Pike');
    expect(screen.queryByTestId('card-review-listing-ok')).toBeNull();
    fireEvent.click(screen.getByTestId('button-approve-listing-l1'));
    expect(mocks.mutate.mock.calls[0][0]).toEqual({ id: 'l1', data: { decision: 'approve', version: 3 } });
  });
  it('shows the seller title while retaining the catalog item for reviewer context', () => {
    mocks.data = [listing({ listingTitle: 'Cars mystery box, unopened' })];
    view();
    expect(screen.getByTestId('text-review-title-l1').textContent).toBe('Cars mystery box, unopened');
    expect(screen.getByText('Catalog item: Mickey Elf')).toBeTruthy();
  });
  it('requires a note to reject and sends it with the version', () => {
    mocks.data = [listing({})];
    view();
    fireEvent.click(screen.getByTestId('button-reject-listing-l1'));
    expect(mocks.mutate).not.toHaveBeenCalled();
    fireEvent.change(screen.getByTestId('input-review-note-l1'), { target: { value: 'Add a lid photo' } });
    fireEvent.click(screen.getByTestId('button-reject-listing-l1'));
    expect(mocks.mutate.mock.calls[0][0]).toEqual({ id: 'l1', data: { decision: 'reject', version: 3, note: 'Add a lid photo' } });
  });
  it('shows a stale warning on 409', () => {
    mocks.data = [listing({})];
    mocks.mutate.mockImplementation((_v, o) => o.onError({ status: 409, data: { error: 'stale' } }));
    view();
    fireEvent.click(screen.getByTestId('button-approve-listing-l1'));
    expect(screen.getByTestId('status-review-result-l1').textContent).toMatch(/changed this listing/);
  });
});

describe('Shopper split', () => {
  it('keeps own pending/rejected out of the public group and hides other sellers', () => {
    const r = splitForShopper([
      listing({ id: 'a', reviewStatus: 'approved' }), listing({ id: 'p', memberId: 'me' }),
      listing({ id: 'r', memberId: 'me', reviewStatus: 'rejected', reviewNote: 'Fix price' }), listing({ id: 'x' }),
      listing({ id: 'old-sale', memberId: 'me', status: 'sold', reviewStatus: 'pending' }),
      listing({ id: 'reserved', status: 'reserved', reviewStatus: 'approved' }),
      listing({ id: 'catalog-photo', reviewStatus: 'approved', photoSource: 'catalog', photoIds: [], photoUrls: ['/catalog.jpg'] }),
      listing({ id: 'missing-photo', reviewStatus: 'approved', photoSource: 'upload', photoIds: [], photoUrls: [] }),
    ], 'me');
    expect(r.publicListings.map(l => l.id)).toEqual(['a', 'catalog-photo']);
    expect(r.awaiting.map(l => l.id)).toEqual(['p']);
    expect(r.changesNeeded.map(l => l.id)).toEqual(['r']);
  });
  it('grandfathers catalog-photo listings from before the seller-photo rule only', () => {
    const result = splitForShopper([
      listing({ id: 'before-rule', reviewStatus: 'approved', createdAt: '2026-11-13T03:42:25.999Z', photoSource: 'catalog', photoIds: [], photoUrls: ['/catalog.jpg'] }),
      listing({ id: 'at-cutoff', reviewStatus: 'approved', createdAt: '2026-11-13T03:42:26.000Z', photoSource: 'catalog', photoIds: [], photoUrls: ['/catalog.jpg'] }),
      listing({ id: 'no-upload', reviewStatus: 'approved', createdAt: '2026-11-14T00:00:00Z', photoSource: 'upload', photoIds: [], photoUrls: [] }),
    ], 'buyer');
    expect(result.publicListings.map(l => l.id)).toEqual(['before-rule']);
  });
});
