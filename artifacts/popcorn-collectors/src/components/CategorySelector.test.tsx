import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Bucket, Listing } from '@workspace/api-client-react';

const m = vi.hoisted(() => ({ shelf: {} as Record<string, unknown>, ref: {} as Record<string, unknown> }));
vi.mock('wouter', () => ({ Link: ({ href, children, ...p }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => <a href={href} {...p}>{children}</a> }));
vi.mock('./CatalogChooser', () => ({ ReferenceCard: ({ item }: { item: { id: string } }) => <div data-testid={`ref-${item.id}`} /> }));
vi.mock('./ReferenceCollections', () => ({ MiniCard: () => null, referenceSections: [] }));
vi.mock('@/lib/referenceCatalog', () => ({
  referenceCatalogItems: [
    { id: 'p1', category: 'pins', releaseStatus: 'announced', releaseDate: null, imageUrl: 'https://img.test/pin-cover.jpg' },
    { id: 's-old', category: 'sippers', releaseStatus: 'released', releaseDate: '2020-01-01' },
  ],
  referenceItemById: new Map([['p1', { id: 'p1', category: 'pins' }], ['e1', { id: 'e1', category: 'ears' }]]),
  findReferenceCatalogItem: (id: string) => new Map([['p1', { id: 'p1', category: 'pins' }], ['e1', { id: 'e1', category: 'ears' }]]).get(id),
  referenceCatalogWithAdditions: () => [
    { id: 'p1', category: 'pins', imageUrl: 'https://img.test/pin-cover.jpg' },
    { id: 'e1', category: 'ears', imageUrl: 'https://img.test/ears-cover.jpg' },
  ],
}));
vi.mock('@/lib/newReleaseReferences', () => ({
  upcomingReferenceReleases: () => [
    { id: 'p1', category: 'pins', releaseStatus: 'announced', releaseDate: null },
    { id: 'ice-cream-1', category: 'ice-cream-buckets', releaseStatus: 'available', releaseDate: '2026-12-08' },
  ],
}));
vi.mock('@workspace/api-client-react', () => ({
  useGetMyShelf: () => m.shelf, useGetMyReferenceWishlist: () => m.ref,
  useGetReferenceCatalogAdditions: () => ({ data: [], isLoading: false, isError: false }),
  useSetReferenceWishlistItem: () => ({ mutate: vi.fn() }), getGetMyReferenceWishlistQueryKey: () => ['x'],
}));
vi.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({}) }));

import { NewReleaseFeed } from './NewReleaseFeed';
import { WishlistNav } from './ReferenceWishlist';
import { marketplaceGroupCounts, listingCollectorCategory } from '@/lib/collectorCategories';
import { CategorySelector } from './CategorySelector';
import type { CollectorCategory } from '@/lib/collectorCategories';

afterEach(cleanup);
const labels = ['Buckets', 'Sippers', 'Pins', 'Loungefly', 'Ears', 'Medallions', 'Ice Cream Buckets'];

describe('shared category selector', () => {
  it('renders image medallions, falls back to letters when absent or broken, and preserves active treatment', () => {
    render(<CategorySelector
      label="Marketplace categories"
      testPrefix="marketplace"
      active="pins"
      images={{ pins: 'https://img.test/pins.jpg' }}
      counts={{ buckets: 0, sippers: 0, pins: 1, loungefly: 0, ears: 0, medallions: 0, 'ice-cream-buckets': 0 }}
      onSelect={() => {}}
    />);
    const pinMark = screen.getByTestId('mark-marketplace-pins');
    const pinImage = pinMark.querySelector('img');
    expect(pinImage?.getAttribute('src')).toBe('https://img.test/pins.jpg');
    expect(pinMark.className).toContain('has-image');
    expect(screen.getByTestId('button-marketplace-pins').className).toContain('active');
    expect(screen.getByTestId('mark-marketplace-ears').textContent).toBe('E');

    fireEvent.error(pinImage!);
    expect(pinMark.querySelector('img')).toBeNull();
    expect(pinMark.textContent).toBe('P');
    expect(pinMark.className).not.toContain('has-image');
    expect(screen.getByTestId('button-marketplace-pins').className).toContain('active');
  });

  it('marketplace category taps select the matching listings and make zero results explicit', () => {
    const listings = [
      { id: 'a', bucketId: '1', productCategory: 'bucket', bucketName: 'Train' },
      { id: 'b', bucketId: '', productCategory: 'pin', itemTitle: 'Marie', bucketName: 'Marie' },
    ] as Listing[];
    function Browser() {
      const [active, select] = useState<CollectorCategory>('buckets');
      const shown = listings.filter(item => listingCollectorCategory(item) === active);
      return <><CategorySelector label="Marketplace categories" testPrefix="marketplace" active={active} counts={marketplaceGroupCounts(listings)} onSelect={select} />
        <section aria-label="Results">{shown.length ? shown.map(item => <p key={item.id}>{item.bucketName}</p>) : <p>No {active} listed right now</p>}</section></>;
    }
    render(<Browser />);
    expect(screen.getByText('Train')).toBeTruthy();
    fireEvent.click(screen.getByTestId('button-marketplace-pins'));
    expect(screen.getByTestId('button-marketplace-pins').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('Marie')).toBeTruthy();
    expect(screen.queryByText('Train')).toBeNull();
    fireEvent.click(screen.getByTestId('button-marketplace-ears'));
    expect(screen.getByText('No ears listed right now')).toBeTruthy();
  });
  it('releases: all labels, counts before filter, default Buckets, zero selectable', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-11T17:00:00Z'));
    const b = { id: 'b1', releaseDate: '2099-01-01' } as Bucket;
    render(<NewReleaseFeed buckets={[b]} renderBucket={x => <div data-testid={`bucket-${x.id}`} />} />);
    const nav = screen.getByTestId('releases-categories');
    expect([...nav.querySelectorAll('.cat-select-label')].map(n => n.textContent)).toEqual(labels);
    expect(screen.getByTestId('mark-releases-pins').querySelector('img')?.getAttribute('src')).toBe('https://img.test/pin-cover.jpg');
    expect(screen.getByTestId('count-releases-buckets').textContent).toBe('1');
    expect(screen.getByTestId('count-releases-pins').textContent).toBe('1');
    expect(screen.getByTestId('count-releases-ice-cream-buckets').textContent).toBe('1');
    expect(screen.getByTestId('count-releases-sippers').textContent).toBe('0');
    expect(screen.getByTestId('bucket-b1')).toBeTruthy();
    expect(screen.getByTestId('button-releases-buckets').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByTestId('button-releases-pins'));
    expect(screen.getByTestId('ref-p1')).toBeTruthy();
    expect(screen.queryByTestId('bucket-b1')).toBeNull();
    fireEvent.click(screen.getByTestId('button-releases-sippers'));
    expect(screen.getByTestId('empty-releases')).toBeTruthy();
    expect(screen.getByTestId('button-releases-sippers').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByTestId('button-releases-ice-cream-buckets'));
    expect(screen.getByTestId('ref-ice-cream-1')).toBeTruthy();
  });

  it('wishlist: root/deep links with deduped, known-only counts', () => {
    m.shelf = { isLoading: false, isError: false, data: { wishlist: [
      { id: 'a', year: 2023, releaseDate: '2023-05-01', imageUrl: 'https://img.test/older-wishlist-bucket.jpg', releases: [] },
      { id: 'a', year: 2023, releaseDate: '2023-05-01', imageUrl: 'https://img.test/older-wishlist-bucket.jpg', releases: [] },
      { id: 'c', year: 2025, releaseDate: '2025-09-01', imageUrl: 'https://img.test/newer-wishlist-bucket.jpg', releases: [] },
    ] } };
    m.ref = { isLoading: false, isError: false, data: [
      { itemId: 'p1', category: 'pins', wishlisted: true }, { itemId: 'p1', category: 'pins', wishlisted: true },
      { itemId: 'gone', category: 'pins', wishlisted: true }, { itemId: 'e1', category: 'ears', wishlisted: false },
    ] };
    render(<WishlistNav active="pins" />);
    expect(screen.getByTestId('link-wishlist-buckets').getAttribute('href')).toBe('/wishlist');
    expect(screen.getByTestId('link-wishlist-medallions').getAttribute('href')).toBe('/wishlist/medallions');
    expect(screen.getByTestId('link-wishlist-pins').getAttribute('aria-current')).toBe('page');
    expect(screen.getByTestId('count-wishlist-buckets').textContent).toBe('2');
    expect(screen.getByTestId('count-wishlist-pins').textContent).toBe('1');
    expect(screen.getByTestId('count-wishlist-ears').textContent).toBe('0');
    expect(screen.getByTestId('mark-wishlist-buckets').querySelector('img')?.getAttribute('src')).toBe('https://img.test/newer-wishlist-bucket.jpg');
    expect(screen.getByTestId('mark-wishlist-pins').querySelector('img')?.getAttribute('src')).toBe('https://img.test/pin-cover.jpg');
  });

  it('wishlist: shows error instead of zero on failure', () => {
    m.shelf = { isLoading: false, isError: true, refetch: vi.fn() };
    m.ref = { isLoading: false, isError: false, data: [] };
    render(<WishlistNav active="buckets" />);
    expect(screen.getByTestId('count-wishlist-buckets').textContent).toBe('?');
    expect(screen.getByRole('alert')).toBeTruthy();
  });

  it('marketplace: counts design groups, not units or sellers', () => {
    const l = (id: string, extra: Partial<Listing>) => ({ id, bucketId: 'x', bucketName: 'X', quantityAvailable: 5, ...extra }) as Listing;
    const listings = [
      l('1', { bucketId: 'bk1', productCategory: 'bucket', memberId: 'a' }),
      l('2', { bucketId: 'bk1', productCategory: 'bucket', memberId: 'b' }),
      l('3', { bucketId: 'bk2', productCategory: 'bucket' }),
      l('4', { bucketId: '', productCategory: 'pin', itemTitle: 'Star Pin' }),
      l('5', { bucketId: '', productCategory: 'pin', itemTitle: 'star  pin' }),
      l('6', { bucketId: '', productCategory: 'medallion', itemTitle: 'Coin' }),
    ];
    expect(marketplaceGroupCounts(listings)).toEqual({ buckets: 2, sippers: 0, pins: 1, loungefly: 0, ears: 0, medallions: 1, 'ice-cream-buckets': 0 });
    expect(listings.filter(x => listingCollectorCategory(x) === 'pins').map(x => x.id)).toEqual(['4', '5']);
  });
});
