import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import type { Bucket, Listing } from '@workspace/api-client-react';
import { groupMarketplaceListings, MarketplaceBucketGroups } from './MarketplaceBucketGroups';

vi.mock('./BucketContributions', () => ({ photoSrc: (url: string) => url }));
afterEach(cleanup);

const offer = (id: number, bucketId: string, price: number, memberId = `seller-${id}`): Listing => ({
  id: String(id), bucketId, bucketName: 'Mickey Elf', price, memberId,
  memberName: memberId, condition: 'Excellent', type: 'sale', sellerZip: id === 1 ? '30301' : '90210', photoUrls: [],
  notes: '', createdAt: '2026-10-27T12:00:00Z',
});

describe('marketplace bucket grouping', () => {
  it('shows one bucket group for different sellers and preserves every individual offer', () => {
    const listings = [offer(1, '311', 35), offer(2, '311', 42)];
    const groups = groupMarketplaceListings(listings);
    expect(groups).toHaveLength(1);
    expect(groups[0].offers).toEqual(listings);
    render(<MarketplaceBucketGroups listings={listings} renderListing={listing =>
      <article key={listing.id}>{listing.memberName}: ${listing.price}</article>} />);
    expect(screen.getAllByTestId('marketplace-bucket-311')).toHaveLength(1);
    expect(screen.getByText('From $35.00')).toBeTruthy();
    expect(screen.getByText('Ships from ZIP 30301')).toBeTruthy();
    expect(screen.getByText('seller-1: $35')).toBeTruthy();
    expect(screen.getByText('seller-2: $42')).toBeTruthy();
    const details = screen.getByTestId('marketplace-bucket-311');
    expect(details.tagName).toBe('DETAILS');
    expect(details.querySelector('summary')).toBeTruthy();
  });

  it('keeps distinct designs with identical names separate and groups multiple posts by the same seller', () => {
    const groups = groupMarketplaceListings([
      offer(1, '311', 35, 'same-seller'), offer(2, '30', 50),
      offer(3, '311', 40, 'same-seller'),
    ]);
    expect(groups.map(group => [group.bucketId, group.offers.length])).toEqual([['311', 2], ['30', 1]]);
  });

  it('updates counts when an offer is removed and handles empty results', () => {
    expect(groupMarketplaceListings([])).toEqual([]);
    render(<MarketplaceBucketGroups listings={[offer(2, '311', 42)]} renderListing={listing =>
      <article key={listing.id}>{listing.memberName}</article>} />);
    expect(screen.getByText('From $42.00')).toBeTruthy();
    expect(screen.getByText('Ships from ZIP 90210')).toBeTruthy();
    expect(screen.queryByText('seller-1')).toBeNull();
  });

  it('uses a seller-uploaded photo for the group cover instead of the catalog image', () => {
    const listing: Listing = { ...offer(1, '311', 35), photoSource: 'upload', photoUrls: ['/seller/item.jpg'] };
    const bucket = { id: '311', name: 'Mickey Elf', imageUrl: '/catalog/mickey-elf.jpg' } as unknown as Bucket;
    const { container } = render(<MarketplaceBucketGroups listings={[listing]} buckets={[bucket]} renderListing={item =>
      <article key={item.id}>{item.memberName}</article>} />);
    const image = container.querySelector('.marketplace-bucket-photo img') as HTMLImageElement;
    expect(image?.getAttribute('src')).toBe('/seller/item.jpg');
    expect(container.innerHTML).not.toContain('/catalog/mickey-elf.jpg');
  });

  it('groups non-bucket items by category and title without catalog links, never by title for buckets', () => {
    const item = (id: number, productCategory: Listing['productCategory'], itemTitle: string): Listing =>
      ({ ...offer(id, `item-${id}`, 20), bucketName: itemTitle, itemTitle, productCategory });
    const listings = [item(5, 'pin', 'Figment Pin'), item(6, 'pin', ' figment  pin'), item(7, 'ears', 'Figment Pin'),
      { ...offer(8, '311', 30), bucketName: 'Figment Pin' }, { ...offer(9, '30', 30), bucketName: 'Figment Pin' }];
    const groups = groupMarketplaceListings(listings);
    expect(groups.map(g => [g.key, g.offers.length])).toEqual([['pin:figment pin', 2], ['ears:figment pin', 1], ['311', 1], ['30', 1]]);
    render(<MarketplaceBucketGroups listings={listings.slice(0, 3)} renderListing={l => <article key={l.id}>{l.id}</article>} />);
    expect(screen.queryByText('View catalog bucket')).toBeNull();
    expect(screen.getByTestId('marketplace-bucket-pin:figment pin').querySelector('.sr-only')?.textContent).toContain('Pins');
  });

  it('shows uncataloged buckets by seller title without linking to a catalog page', () => {
    const listing: Listing = {
      ...offer(17, 'item-17', 28), productCategory: 'bucket',
      itemTitle: 'Cedar Point Holiday Bucket', bucketName: 'Cedar Point Holiday Bucket',
    };
    render(<MarketplaceBucketGroups listings={[listing]} renderListing={item =>
      <article key={item.id}>{item.memberName}</article>} />);
    const group = screen.getByTestId('marketplace-bucket-bucket:cedar point holiday bucket');
    expect(group.querySelector('.marketplace-bucket-photo img')).toBeNull();
    expect(group.querySelector('.sr-only')?.textContent).toContain('Other bucket');
    expect(screen.queryByText('View catalog bucket')).toBeNull();
  });
});
