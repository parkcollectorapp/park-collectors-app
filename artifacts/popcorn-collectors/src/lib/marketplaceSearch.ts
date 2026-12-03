import type { Listing } from '@workspace/api-client-react';

export type MarketplaceSort = 'newest' | 'price-low' | 'price-high';

export type MarketplaceFilters = {
  minPrice: string;
  maxPrice: string;
  condition: string;
  park: string;
  sort: MarketplaceSort;
};

export const defaultMarketplaceFilters: MarketplaceFilters = {
  minPrice: '',
  maxPrice: '',
  condition: '',
  park: '',
  sort: 'newest',
};

export function searchMarketplaceListings(listings: Listing[], query: string): Listing[] {
  const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return listings;

  return listings.filter(listing => {
    const searchableText = [
      listing.itemTitle,
      listing.bucketName,
      listing.memberName,
      listing.productCategory,
      listing.condition,
      listing.notes,
    ].filter(Boolean).join(' ').toLocaleLowerCase();

    return terms.every(term => searchableText.includes(term));
  });
}

export function filterMarketplaceListings(
  listings: Listing[],
  query: string,
  filters: MarketplaceFilters,
  parksForListing: (listing: Listing) => string[] = () => [],
): Listing[] {
  const minPrice = filters.minPrice.trim() ? Number(filters.minPrice) : null;
  const maxPrice = filters.maxPrice.trim() ? Number(filters.maxPrice) : null;
  const matched = searchMarketplaceListings(listings, query).filter(listing => {
    if (minPrice !== null && Number.isFinite(minPrice) && listing.price < minPrice) return false;
    if (maxPrice !== null && Number.isFinite(maxPrice) && listing.price > maxPrice) return false;
    if (filters.condition && listing.condition !== filters.condition) return false;
    if (filters.park && !parksForListing(listing).some(park => park.toLocaleLowerCase() === filters.park.toLocaleLowerCase())) return false;
    return true;
  });

  return matched.sort((a, b) => {
    if (filters.sort === 'price-low') return a.price - b.price || Date.parse(b.createdAt) - Date.parse(a.createdAt);
    if (filters.sort === 'price-high') return b.price - a.price || Date.parse(b.createdAt) - Date.parse(a.createdAt);
    return Date.parse(b.createdAt) - Date.parse(a.createdAt);
  });
}
