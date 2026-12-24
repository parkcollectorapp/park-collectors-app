import type { Bucket, Listing, ReferenceWishlistEntry } from '@workspace/api-client-react';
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

type ReferenceCoverItem = { category: string; imageUrl?: string | null };

/** Pick the newest available bucket photo and first sourced photo per reference category. */
export function collectorCategoryCoverImages(
  buckets: readonly Bucket[] | undefined,
  references: readonly ReferenceCoverItem[] = [],
): Partial<Record<CollectorCategory, string>> {
  const images: Partial<Record<CollectorCategory, string>> = {};
  const bucketPhotos: Array<{ imageUrl: string; releaseDate: string; order: number }> = [];
  let order = 0;

  for (const bucket of buckets ?? []) {
    const bucketDate = bucket.releaseDate ?? `${String(bucket.year).padStart(4, '0')}-00-00`;
    if (bucket.imageUrl?.trim()) bucketPhotos.push({ imageUrl: bucket.imageUrl, releaseDate: bucketDate, order: order++ });
    for (const release of bucket.releases ?? []) {
      if (release.imageUrl?.trim()) {
        bucketPhotos.push({
          imageUrl: release.imageUrl,
          releaseDate: release.releaseDate ?? `${String(release.year).padStart(4, '0')}-00-00`,
          order: order++,
        });
      }
    }
  }
  bucketPhotos.sort((a, b) => b.releaseDate.localeCompare(a.releaseDate) || a.order - b.order);
  if (bucketPhotos[0]) images.buckets = bucketPhotos[0].imageUrl;

  for (const item of references) {
    const imageUrl = item.imageUrl?.trim();
    if (!imageUrl || item.category === 'buckets') continue;
    const category = item.category as CollectorCategory;
    if (collectorCategories.some(entry => entry.key === category) && !images[category]) images[category] = imageUrl;
  }
  return images;
}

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
