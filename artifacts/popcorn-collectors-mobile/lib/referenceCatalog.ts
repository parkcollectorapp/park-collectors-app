import type { Bucket, DynamicReferenceCatalogItem } from '@workspace/api-client-react';
import {
  isReferenceNewRelease,
  referenceCatalogItems,
  referenceItemById,
  type ReferenceCatalogItem,
  type ReferenceCategory,
} from '@workspace/api-zod/reference-catalog';

export {
  isReferenceNewRelease,
  referenceCatalogItems,
  referenceItemById,
  type ReferenceCatalogItem,
  type ReferenceCategory,
};

/**
 * Catalog categories in the website chooser's order, with its labels.
 * Mirrors artifacts/popcorn-collectors/src/lib/collectorCategories.ts and
 * the referenceCatalogs map in components/CatalogChooser.tsx.
 */
export const collectorCategories = [
  { key: 'buckets', label: 'Buckets', mark: 'B' },
  { key: 'sippers', label: 'Sippers', mark: 'S' },
  { key: 'pins', label: 'Pins', mark: 'P' },
  { key: 'loungefly', label: 'Loungefly', mark: 'L' },
  { key: 'ears', label: 'Ears', mark: 'E' },
  { key: 'medallions', label: 'Medallions', mark: 'M' },
  { key: 'ice-cream-buckets', label: 'Ice Cream Buckets', mark: 'I' },
] as const;
export type CollectorCategory = (typeof collectorCategories)[number]['key'];
export type ReferenceCategoryKey = Exclude<CollectorCategory, 'buckets'>;
export const collectorCategoryLabel = (key: CollectorCategory): string =>
  collectorCategories.find((category) => category.key === key)?.label ?? key;

/**
 * Shelf sections for reference categories, in the website's collection-nav
 * order (components/ReferenceCollections.tsx collectionSections, minus
 * buckets). `collectionTitle` is the website's per-category collection page
 * title; `sectionLabel` is what its detail-page toggle calls the shelf.
 */
export const referenceSections: ReadonlyArray<{
  key: ReferenceCategoryKey;
  label: string;
  collectionTitle: string;
  wishlistTitle: string;
}> = [
  { key: 'pins', label: 'Pin Board', collectionTitle: 'Pin Board', wishlistTitle: 'Pin wish list' },
  { key: 'loungefly', label: 'Loungefly', collectionTitle: 'Loungefly collection', wishlistTitle: 'Loungefly wish list' },
  { key: 'ears', label: 'Ears', collectionTitle: 'Ears collection', wishlistTitle: 'Ears wish list' },
  { key: 'medallions', label: 'Medallions', collectionTitle: 'Medallions collection', wishlistTitle: 'Medallions wish list' },
  { key: 'sippers', label: 'Sippers', collectionTitle: 'Sippers collection', wishlistTitle: 'Sippers wish list' },
  { key: 'ice-cream-buckets', label: 'Ice Cream Buckets', collectionTitle: 'Ice Cream Buckets collection', wishlistTitle: 'Ice Cream Buckets wish list' },
];
export const referenceSectionFor = (key: string) => referenceSections.find((section) => section.key === key);

/** Same date formatting as the website's formatCatalogDate. */
export function formatCatalogDate(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return value;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(date);
}

/** Today (YYYY-MM-DD) in America/New_York, matching the website's release checks. */
export function newYorkToday(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

/** The website's "NEW RELEASE" test for a reference item right now. */
export function isReferenceItemNewRelease(item: ReferenceCatalogItem): boolean {
  return isReferenceNewRelease(item, `${newYorkToday().slice(0, 7)}-01`);
}

export function isReferenceItemUpcoming(item: ReferenceCatalogItem): boolean {
  return item.releaseStatus === 'announced' && (!item.releaseDate || item.releaseDate > newYorkToday());
}

/** Availability line as shown on the website's reference catalog cards. */
export function referenceCardAvailability(item: ReferenceCatalogItem): string {
  if (item.releaseDate) {
    return `${isReferenceItemUpcoming(item) ? 'Expected release' : 'Released'} ${formatCatalogDate(item.releaseDate)}`;
  }
  if (item.releaseStatus === 'announced') {
    return `Announced ${formatCatalogDate(item.reportedOn)} · Release date TBA`;
  }
  return `${item.listingEvidence ? 'Listed by source' : 'Reported available'} ${formatCatalogDate(item.reportedOn)}`;
}

/** Availability line as shown on the website's reference item detail page. */
export function referenceDetailAvailability(item: ReferenceCatalogItem): string {
  if (item.releaseDate) {
    return `${item.releaseStatus === 'announced' ? 'Expected release' : 'Released'} ${formatCatalogDate(item.releaseDate)}`;
  }
  if (item.releaseStatus === 'announced') {
    return `Announced ${formatCatalogDate(item.reportedOn)} · Release date TBA`;
  }
  const sourceState =
    item.availability && item.availability !== 'Available'
      ? 'Source date reported'
      : item.listingEvidence
        ? 'Listed by source'
        : 'Reported available';
  return `${sourceState} ${formatCatalogDate(item.reportedOn)}`;
}

function dateOnly(value: string | Date | null | undefined): string | null {
  if (!value) return null;
  return value instanceof Date ? value.toISOString().slice(0, 10) : value.slice(0, 10);
}

/** Merge the API's dynamic additions over the static catalog — the website's referenceCatalogWithAdditions. */
export function dynamicReferenceItem(item: DynamicReferenceCatalogItem): ReferenceCatalogItem {
  return {
    ...item,
    releaseDate: dateOnly(item.releaseDate),
    reportedOn: dateOnly(item.reportedOn) ?? '',
  };
}

export function referenceCatalogWithAdditions(additions?: DynamicReferenceCatalogItem[]): ReferenceCatalogItem[] {
  const byId = new Map<string, ReferenceCatalogItem>(referenceCatalogItems.map((item) => [item.id, item]));
  for (const item of additions ?? []) byId.set(item.id, dynamicReferenceItem(item));
  return [...byId.values()];
}

export function findReferenceCatalogItem(
  itemId: string,
  additions?: DynamicReferenceCatalogItem[],
): ReferenceCatalogItem | undefined {
  const dynamic = additions?.find((item) => item.id === itemId);
  return dynamic ? dynamicReferenceItem(dynamic) : referenceItemById.get(itemId);
}

/**
 * Chooser cover photos, mirroring the website's collectorCategoryCoverImages:
 * the newest available bucket photo, and the first sourced photo per
 * reference category.
 */
export function collectorCategoryCoverImages(
  buckets: readonly Bucket[] | undefined,
  references: readonly ReferenceCatalogItem[] = [],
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
          releaseDate: release.releaseDate ?? `${String(bucket.year).padStart(4, '0')}-00-00`,
          order: order++,
        });
      }
    }
  }
  bucketPhotos.sort((a, b) => b.releaseDate.localeCompare(a.releaseDate) || a.order - b.order);
  if (bucketPhotos[0]) images.buckets = bucketPhotos[0].imageUrl;
  for (const item of references) {
    const imageUrl = item.imageUrl?.trim();
    if (!imageUrl || item.category === ('buckets' as string)) continue;
    const category = item.category as CollectorCategory;
    if (collectorCategories.some((entry) => entry.key === category) && !images[category]) {
      images[category] = imageUrl;
    }
  }
  return images;
}
