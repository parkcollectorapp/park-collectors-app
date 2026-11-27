import type { Listing } from '@workspace/api-client-react';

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
