import type { Listing, ReferenceWishlistEntry } from '@workspace/api-client-react';
import { listingCategory, marketplaceGroupKey, type ProductCategory } from './listingCategories';

/** Same order and labels as the Catalog chooser. */
export const collectorCategories = [
  { key: 'buckets', label: 'Buckets', mark: 'B' },
  { key: 'sippers', label: 'Sippers', mark: 'S' },
  { key: 'pins', label: 'Pins', mark: 'P' },
  { key: 'loungefly', label: 'Loungefly', mark: 'L' },
  { key: 'ears', label: 'Ears', mark: 'E' },
  { key: 'medallions', label: 'Medallions', mark: 'M' },
  { key: 'ice-cream-buckets', label: 'Ice Cream Buckets', mark: 'I' },
] as const;
export type CollectorCategory = typeof collectorCategories[number]['key'];
export type CategoryCounts = Record<CollectorCategory, number>;
export const collectorCategoryLabel = (key: CollectorCategory) => collectorCategories.find(c => c.key === key)!.label;

export const emptyCounts = (): CategoryCounts => ({ buckets: 0, sippers: 0, pins: 0, loungefly: 0, ears: 0, medallions: 0, 'ice-cream-buckets': 0 });

const fromProduct: Record<ProductCategory, CollectorCategory> = {
  bucket: 'buckets', sipper: 'sippers', pin: 'pins', loungefly: 'loungefly', ears: 'ears', medallion: 'medallions', 'ice-cream-bucket': 'ice-cream-buckets',
};
export const listingCollectorCategory = (listing: Listing) => fromProduct[listingCategory(listing)];

export function countBy<T>(items: T[], categoryOf: (item: T) => CollectorCategory) {
  const counts = emptyCounts();
  for (const item of items) counts[categoryOf(item)] += 1;
  return counts;
}

/** Marketplace: one per public design group/card, never stock units or duplicate sellers. */
export function marketplaceGroupCounts(publicListings: Listing[]) {
  const seen = new Map<string, CollectorCategory>();
  for (const l of publicListings) { const k = marketplaceGroupKey(l); if (!seen.has(k)) seen.set(k, listingCollectorCategory(l)); }
  return countBy([...seen.values()], c => c);
}

/** Wishlist: deduped bucket ids plus wishlisted, known reference items. */
export function wishlistCounts(bucketIds: string[], reference: ReferenceWishlistEntry[], known: (id: string) => { category: string } | undefined) {
  const counts = emptyCounts();
  counts.buckets = new Set(bucketIds).size;
  const ids = new Set<string>();
  for (const e of reference) {
    if (!e.wishlisted || ids.has(e.itemId)) continue;
    const item = known(e.itemId);
    if (!item || item.category !== e.category) continue;
    ids.add(e.itemId);
    counts[e.category as CollectorCategory] += 1;
  }
  return counts;
}
