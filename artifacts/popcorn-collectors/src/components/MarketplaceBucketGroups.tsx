import type { ReactNode } from 'react';
import { ChevronDown, Popcorn } from 'lucide-react';
import { Link } from 'wouter';
import type { Bucket, Listing } from '@workspace/api-client-react';
import { photoSrc } from './BucketContributions';
import { categoryLabels, listingCategory, marketplaceGroupKey } from '@/lib/listingCategories';
import './marketplace-bucket-groups.css';

// The listings API resolves release IDs to their canonical catalog design ID.
// Never group buckets by name: identically named buckets can be distinct designs.
// Non-bucket items (synthetic item-{id} bucketIds) group by category + title instead.
export function groupMarketplaceListings(listings: Listing[]) {
  const groups = new Map<string, Listing[]>();
  for (const listing of listings) {
    const key = marketplaceGroupKey(listing);
    const group = groups.get(key);
    if (group) group.push(listing);
    else groups.set(key, [listing]);
  }
  return [...groups].map(([key, offers]) => ({ key, bucketId: offers[0].bucketId, category: listingCategory(offers[0]), offers }));
}

export function MarketplaceBucketGroups({ listings, buckets, renderListing, showCatalogLink = true }: {
  listings: Listing[];
  buckets?: Bucket[];
  renderListing: (listing: Listing) => ReactNode;
  showCatalogLink?: boolean;
}) {
  const catalog = new Map(buckets?.map(bucket => [bucket.id, bucket]));
  return <div className="marketplace-bucket-groups">
    {groupMarketplaceListings(listings).map(({ key, bucketId, category, offers }) => {
      const isBucket = category === 'bucket';
      const isCatalogBucket = isBucket && !bucketId.startsWith('item-');
      const bucket = isBucket ? catalog.get(bucketId) : undefined;
      const name = bucket?.name ?? (isBucket ? offers[0].bucketName : offers[0].itemTitle || offers[0].bucketName);
      const image = offers.find(offer => offer.photoUrls?.length)?.photoUrls?.[0];
      return <details key={key} className="marketplace-bucket-group surface" data-testid={`marketplace-bucket-${key}`}>
        <summary className="marketplace-bucket-summary">
          <span className="marketplace-bucket-photo">{image
            ? <img src={photoSrc(image)} alt={name} loading="lazy" />
            : <Popcorn size={44} aria-hidden="true" />}</span>
          <span className="marketplace-bucket-heading">
            <h2 className="story">{name}</h2>
            {(!isBucket || !isCatalogBucket) && <span className="listing-category" data-testid={`text-group-category-${key}`}>{isBucket ? 'Other bucket' : categoryLabels[category]}</span>}
            <span className="marketplace-offer-count">{offers.length} {offers.length === 1 ? 'listing' : 'listings'} available</span>
            <span className="marketplace-offer-hint">View seller listings, prices &amp; photos</span>
          </span>
          <ChevronDown className="marketplace-offer-chevron" size={24} aria-hidden="true" />
        </summary>
        <div className="marketplace-bucket-offers">
          {isCatalogBucket && showCatalogLink && <Link href={`/bucket/${bucketId}`} className="text-link">View catalog bucket</Link>}
          <div className="listing-grid">{offers.map(renderListing)}</div>
        </div>
      </details>;
    })}
  </div>;
}
