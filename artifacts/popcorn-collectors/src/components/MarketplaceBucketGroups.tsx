import type { ReactNode } from 'react';
import { ChevronDown, Popcorn } from 'lucide-react';
import type { Bucket, Listing } from '@workspace/api-client-react';
import { categoryLabels, listingCategory, marketplaceGroupKey } from '@/lib/listingCategories';
import { centsLabel } from '@/lib/marketplaceMoney';
import { marketplacePhotoUrl } from '@/lib/marketplacePhotoUrl';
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

export function MarketplaceBucketGroups({ listings, buckets, renderListing }: {
  listings: Listing[];
  buckets?: Bucket[];
  renderListing: (listing: Listing) => ReactNode;
}) {
  const catalog = new Map(buckets?.map(bucket => [bucket.id, bucket]));
  return <div className="marketplace-bucket-groups">
    {groupMarketplaceListings(listings).map(({ key, bucketId, category, offers }) => {
      const isBucket = category === 'bucket';
      const isCatalogBucket = isBucket && !bucketId.startsWith('item-');
      const bucket = isBucket ? catalog.get(bucketId) : undefined;
      const name = bucket?.name ?? (isBucket ? offers[0].bucketName : offers[0].itemTitle || offers[0].bucketName);
      const previewOffer = [...offers].filter(offer => offer.type !== 'trade').sort((a, b) => a.price - b.price)[0] ?? offers[0];
      const image = previewOffer.photoUrls?.[0] ?? offers.find(offer => offer.photoUrls?.length)?.photoUrls?.[0];
      return <details key={key} className="marketplace-bucket-group surface" data-testid={`marketplace-bucket-${key}`}>
        <summary className="marketplace-bucket-summary">
          <span className="marketplace-bucket-photo">{image
            ? <img src={marketplacePhotoUrl(image, 'thumbnail')} alt={name} loading="lazy" decoding="async" />
            : <Popcorn size={44} aria-hidden="true" />}</span>
          <span className="marketplace-bucket-heading">
            <span className="sr-only">{name} · {offers.length} available listing{offers.length === 1 ? '' : 's'} · {(!isBucket || !isCatalogBucket) ? (isBucket ? 'Other bucket' : categoryLabels[category]) : 'Popcorn bucket'}</span>
            <span className="marketplace-group-price">{previewOffer.type === 'trade' ? 'Trade listing' : `From ${centsLabel(Math.round(previewOffer.price * 100))}`}</span>
            <span className="marketplace-group-origin">Ships from ZIP {previewOffer.sellerZip || 'not provided'}</span>
          </span>
          <ChevronDown className="marketplace-offer-chevron" size={24} aria-hidden="true" />
        </summary>
        <div className="marketplace-bucket-offers">
          <div className="listing-grid">{offers.map(renderListing)}</div>
        </div>
      </details>;
    })}
  </div>;
}
