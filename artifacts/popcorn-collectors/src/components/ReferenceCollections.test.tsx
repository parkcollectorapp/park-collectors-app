import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReferenceCatalogItem } from '@/lib/referenceCatalog';

const item: ReferenceCatalogItem = {
  id: 'pin-1', category: 'pins', name: 'Lantern Pin', year: 2026, resorts: ['Resort One'], location: 'Shop A',
  releaseDate: '2026-03-04', reportedOn: '2026-03-05', price: '$19.99', notes: 'Glow', imageUrl: 'https://img.test/a.jpg',
  imageCredit: 'Photog', sourceUrl: 'https://src.test/a', sourceTitle: 'Source A',
};
const m = vi.hoisted(() => ({ data: [] as unknown[], mutate: vi.fn(), invalidate: vi.fn() }));
vi.mock('@/lib/referenceCatalog', () => ({
  referenceCatalogAsOf: '2026-10-31', referenceCatalogItems: [], referenceItemsFor: () => [],
  get referenceItemById() { return new Map([[item.id, item]]); },
  findReferenceCatalogItem: (id: string) => id === item.id ? item : undefined,
  referenceCatalogWithAdditions: () => [item],
}));
vi.mock('wouter', () => ({ Link: ({ href, children, ...p }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => <a href={href} {...p}>{children}</a> }));
vi.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({ invalidateQueries: m.invalidate }) }));
vi.mock('@workspace/api-client-react', () => ({
  useGetMyShelf: () => ({ data: { buckets: [], wishlist: [] }, isLoading: false, isError: false }),
  useGetReferenceCatalogAdditions: () => ({ data: [], isLoading: false, isError: false }),
  useGetMyReferenceCollection: () => ({ data: m.data, isLoading: false, isError: false, refetch: vi.fn() }),
  useGetMemberReferenceCollection: () => ({ data: m.data, isLoading: false, isError: false, refetch: vi.fn() }),
  useSetReferenceCollectionItem: () => ({ mutate: m.mutate }),
  useUpdateBucketState: () => ({ mutate: vi.fn(), isPending: false }),
  useSubmitCatalogDiscovery: () => ({ mutate: vi.fn(), isPending: false }),
  useSubmitReferenceReleaseReport: () => ({ mutate: vi.fn(), isPending: false }),
  identifyCatalogPhoto: vi.fn(),
  useGetMyReferenceWishlist: () => ({ data: [], isLoading: false, isError: false }),
  useSetReferenceWishlistItem: () => ({ mutate: vi.fn() }),
  getGetMyReferenceWishlistQueryKey: () => ['wish'],
  getGetMyReferenceCollectionQueryKey: () => ['mine'], getGetMemberReferenceCollectionQueryKey: (id: string) => ['member', id],
}));

import { ReferenceCollectionPage, MemberReferenceCollection } from './ReferenceCollections';
import { ReferenceItemDetail } from './ReferenceItemDetail';

afterEach(() => { cleanup(); m.data = []; m.mutate.mockReset(); });

describe('reference item detail', () => {
  it('shows not found for mismatched category', () => {
    render(<ReferenceItemDetail category="ears" itemId="pin-1" />);
    expect(screen.getByTestId('page-reference-not-found')).toBeTruthy();
  });
  it('adds an item and shows backlinks', () => {
    render(<ReferenceItemDetail category="pins" itemId="pin-1" />);
    expect(screen.getByTestId('link-back-collection').getAttribute('href')).toBe('/collection/pins');
    expect(screen.getByTestId('link-detail-source').getAttribute('href')).toBe('https://src.test/a');
    fireEvent.click(screen.getByTestId('button-toggle-reference'));
    expect(m.mutate.mock.calls[0][0]).toEqual({ itemId: 'pin-1', data: { owned: true } });
  });
  it('shows a save error', () => {
    m.mutate.mockImplementation((_v, o) => o.onError(new Error('nope')));
    render(<ReferenceItemDetail category="pins" itemId="pin-1" />);
    fireEvent.click(screen.getByTestId('button-toggle-reference'));
    expect(screen.getByTestId('text-toggle-error').textContent).toContain('nope');
  });
});

describe('reference collections', () => {
  it('lists owned items with navigation to all seven collections', () => {
    m.data = [{ itemId: 'pin-1', category: 'pins', owned: true }];
    render(<ReferenceCollectionPage category="pins" />);
    expect(screen.getByTestId('board-pins')).toBeTruthy();
    expect(screen.getByTestId('link-collection-item-pin-1').getAttribute('href')).toBe('/catalog/pins/pin-1');
    expect(screen.getByTestId('card-collection-pin-1')).toBeTruthy();
    expect(screen.getByTestId('link-collection-buckets').getAttribute('href')).toBe('/collection');
    expect(screen.getByTestId('link-collection-ice-cream-buckets').getAttribute('href')).toBe('/collection/ice-cream-buckets');
    fireEvent.click(screen.getByTestId('button-remove-pin-1'));
    expect(m.mutate.mock.calls[0][0]).toEqual({ itemId: 'pin-1', data: { owned: false } });
  });
  it('renders member collection switcher', () => {
    m.data = [{ itemId: 'pin-1', category: 'pins', owned: true }];
    render(<MemberReferenceCollection memberId="u1" />);
    expect(screen.getByTestId('board-pins')).toBeTruthy();
    expect(screen.queryByTestId('button-remove-pin-1')).toBeNull();
    expect(screen.getByTestId('card-collection-pin-1')).toBeTruthy();
    fireEvent.click(screen.getByTestId('tab-member-ears'));
    expect(screen.queryByTestId('board-pins')).toBeNull();
    expect(screen.queryByTestId('card-collection-pin-1')).toBeNull();
  });
  it('keeps the empty state and other collection categories off the pin board', () => {
    const { rerender } = render(<ReferenceCollectionPage category="pins" />);
    expect(screen.queryByTestId('board-pins')).toBeNull();
    expect(screen.getByTestId('link-empty-catalog').getAttribute('href')).toBe('/catalog/pins');
    rerender(<ReferenceCollectionPage category="ears" />);
    expect(screen.queryByTestId('board-pins')).toBeNull();
    expect(screen.getByTestId('link-empty-catalog').getAttribute('href')).toBe('/catalog/ears');
  });
  it('shows removal errors without taking the pin off its board', () => {
    m.data = [{ itemId: 'pin-1', category: 'pins', owned: true }];
    m.mutate.mockImplementation((_v, o) => { o.onError(new Error('Please retry')); o.onSettled(); });
    render(<ReferenceCollectionPage category="pins" />);
    fireEvent.click(screen.getByTestId('button-remove-pin-1'));
    expect(screen.getByRole('alert').textContent).toContain('Please retry');
    expect(screen.getByTestId('card-collection-pin-1')).toBeTruthy();
  });
});
