import { describe, expect, it } from 'vitest';
import type { Listing } from '@workspace/api-client-react';
import { defaultMarketplaceFilters, filterMarketplaceListings, searchMarketplaceListings } from './marketplaceSearch';

const listing = (id: string, values: Partial<Listing> = {}) => ({
  id,
  bucketName: 'Figment Festival Bucket',
  memberId: 'member-1',
  memberName: 'Alex Rivera',
  type: 'sale',
  price: 40,
  condition: 'Like new',
  notes: 'Includes original strap',
  createdAt: '2026-01-01',
  photoIds: ['photo-1'],
  photoSource: 'upload',
  productCategory: 'bucket',
  ...values,
}) as unknown as Listing;

describe('searchMarketplaceListings', () => {
  const listings = [
    listing('bucket-1'),
    listing('pin-1', {
      bucketName: 'Haunted Mansion pin',
      itemTitle: 'Haunted Mansion pin',
      memberName: 'Morgan Lee',
      productCategory: 'pin',
      condition: 'New in package',
      notes: 'Limited release',
    }),
  ];

  it('matches listing names, sellers, condition, and notes without case sensitivity', () => {
    expect(searchMarketplaceListings(listings, 'figment')).toEqual([listings[0]]);
    expect(searchMarketplaceListings(listings, 'morgan lee')).toEqual([listings[1]]);
    expect(searchMarketplaceListings(listings, 'new package')).toEqual([listings[1]]);
    expect(searchMarketplaceListings(listings, 'original strap')).toEqual([listings[0]]);
  });

  it('returns all listings for a blank query and none for an unmatched query', () => {
    expect(searchMarketplaceListings(listings, '   ')).toEqual(listings);
    expect(searchMarketplaceListings(listings, 'spaceship')).toEqual([]);
  });

  it('filters by price range, condition, and park then sorts by price', () => {
    const results = filterMarketplaceListings(listings, '', {
      ...defaultMarketplaceFilters, minPrice: '20', maxPrice: '45', condition: 'New in package', park: 'EPCOT', sort: 'price-low',
    }, item => item.id === 'pin-1' ? ['EPCOT'] : ['Magic Kingdom']);
    expect(results.map(item => item.id)).toEqual(['pin-1']);
  });

  it('sorts the remaining results by newest or highest price', () => {
    const values = [listing('expensive-old', { price: 60, createdAt: '2026-01-01' }), listing('cheap-new', { price: 20, createdAt: '2026-02-01' })];
    expect(filterMarketplaceListings(values, '', defaultMarketplaceFilters).map(item => item.id)).toEqual(['cheap-new', 'expensive-old']);
    expect(filterMarketplaceListings(values, '', { ...defaultMarketplaceFilters, sort: 'price-high' }).map(item => item.id)).toEqual(['expensive-old', 'cheap-new']);
    expect(filterMarketplaceListings(values, '', { ...defaultMarketplaceFilters, sort: 'price-low' }).map(item => item.id)).toEqual(['cheap-new', 'expensive-old']);
  });
});
