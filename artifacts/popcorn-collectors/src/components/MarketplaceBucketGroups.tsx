import type { ReactNode } from 'react';
import { ChevronDown, Popcorn } from 'lucide-react';
import { Link } from 'wouter';
import type { Bucket, Listing } from '@workspace/api-client-react';
import { photoSrc } from './BucketContributions';
import './marketplace-bucket-groups.css';

// The listings API resolves release IDs to their canonical catalog design ID.
// Never group by name: identically named buckets can be distinct designs.
export function groupMarketplaceListings(listings: Listing[]) {
  const groups = new Map<string, Listing[]>();
  for (const listing of listings) {
    const group = groups.get(listing.bucketId);
    if (group) group.push(listing);
    else groups.set(listing.bucketId, [listing]);
  }
  return [...groups].map(([bucketId, offers]) => ({ bucketId, offers }));
}

export function MarketplaceBucketGroups({ listings, buckets, renderListing }: {
  listings: Listing[];
  buckets?: Bucket[];
  renderListing: (listing: Listing) => ReactNode;
}) {
  const catalog = new Map(buckets?.map(bucket => [bucket.id, bucket]));
  return <div className="marketplace-bucket-groups">
    {groupMarketplaceListings(listings).map(({ bucketId, offers }) => {
      const bucket = catalog.get(bucketId);
      const name = bucket?.name ?? offers[0].bucketName;
      const image = bucket?.imageUrl ?? offers.find(offer => offer.photoUrls?.length)?.photoUrls?.[0];
      return <details key={bucketId} className="marketplace-bucket-group surface" data-testid={`marketplace-bucket-${bucketId}`}>
        <summary className="marketplace-bucket-summary">
          <span className="marketplace-bucket-photo">{image
            ? <img src={photoSrc(image)} alt={name} loading="lazy" />
            : <Popcorn size={44} aria-hidden="true" />}</span>
          <span className="marketplace-bucket-heading">
            <h2 className="story">{name}</h2>
            <span className="marketplace-offer-count">{offers.length} {offers.length === 1 ? 'listing' : 'listings'} available</span>
            <span className="marketplace-offer-hint">View seller listings, prices &amp; photos</span>
          </span>
          <ChevronDown className="marketplace-offer-chevron" size={24} aria-hidden="true" />
        </summary>
        <div className="marketplace-bucket-offers">
          <Link href={`/bucket/${bucketId}`} className="text-link">View catalog bucket</Link>
          <div className="listing-grid">{offers.map(renderListing)}</div>
        </div>
      </details>;
    })}
  </div>;
}
