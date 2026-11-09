import type { Listing, ListingInput } from '@workspace/api-client-react';

export const productCategories = ['bucket', 'sipper', 'pin', 'loungefly', 'medallion', 'ears'] as const;
export type ProductCategory = typeof productCategories[number];
export const categoryLabels: Record<ProductCategory, string> = {
  bucket: 'Popcorn Bucket', sipper: 'Sippers', pin: 'Pins', loungefly: 'Loungefly', medallion: 'Medallions', ears: 'Ears',
};
export const RESELLER_MEMBER_TYPE = 'Disney Shopper';
export const isReseller = (profile?: { memberType?: string | null } | null) => profile?.memberType === RESELLER_MEMBER_TYPE;

export type CategorizedInput = ListingInput;
type CategorizedListing = Listing;

export function listingCategory(listing: Listing): ProductCategory {
  const c = (listing as CategorizedListing).productCategory;
  return c && productCategories.includes(c) ? c : 'bucket';
}
export const categoryLabel = (listing: Listing) => categoryLabels[listingCategory(listing)];
export const isBucketCategory = (c?: ProductCategory) => !c || c === 'bucket';

export function blankListingInput(bucketId = ''): CategorizedInput {
  return { bucketId, type: 'sale', price: 0, shippingPrice: 0, condition: '', notes: '', photoSource: 'catalog', photoIds: [], productCategory: 'bucket', quantityAvailable: 1, bundleEligible: true };
}

/** Builds a form from a listing. Never carries the listing/order ID, so duplicating always creates a fresh listing. */
export function listingToInput(listing: Listing, mode: 'edit' | 'duplicate' = 'duplicate'): CategorizedInput {
  const category = listingCategory(listing);
  const bucket = category === 'bucket';
  return {
    bucketId: bucket ? listing.bucketId : '', type: listing.type, price: listing.price, shippingPrice: 0,
    sellerZip: listing.sellerZip, packageWeightOz: listing.packageWeightOz, condition: listing.condition, notes: listing.notes,
    photoSource: bucket ? listing.photoSource ?? 'catalog' : 'upload', photoIds: [...(listing.photoIds ?? [])],
    productCategory: category, itemTitle: bucket ? undefined : (listing as CategorizedListing).itemTitle ?? listing.bucketName,
    referenceItemId: bucket ? null : listing.referenceItemId ?? null,
    saleUnit: listing.saleUnit ?? 'single', itemCount: listing.itemCount ?? 1,
    quantityAvailable: Math.max(1, Math.min(1000, Math.trunc(listing.quantityAvailable ?? 1) || 1)),
    bundleEligible: listing.bundleEligible !== false,
    // Edits carry the optimistic-edit token; duplicates are fresh listings and must not.
    ...(mode === 'edit' && listing.inventoryVersion != null ? { inventoryVersion: listing.inventoryVersion } : {}),
  };
}

/** Normalises the payload: bucket listings drop itemTitle; non-bucket listings send empty bucketId and uploaded photos. */
export function normaliseListingInput(input: CategorizedInput): CategorizedInput {
  const form: CategorizedInput = { ...input, quantityAvailable: Math.max(1, Math.min(1000, Math.trunc(input.quantityAvailable ?? 1) || 1)), bundleEligible: input.bundleEligible !== false };
  if (isBucketCategory(form.productCategory)) { const { itemTitle: _drop, ...rest } = form; void _drop; return { ...rest, productCategory: 'bucket', referenceItemId: null }; }
  return { ...form, bucketId: '', photoSource: 'upload', itemTitle: (form.itemTitle ?? '').trim() };
}

export function validateCategory(form: CategorizedInput): string {
  if (isBucketCategory(form.productCategory)) return form.bucketId ? '' : 'Choose a bucket from the catalog.';
  const title = (form.itemTitle ?? '').trim();
  if (!title) return 'Give this item a title.';
  if (title.length > 200) return 'Keep the item title to 200 characters or fewer.';
  if (!form.photoIds?.length) return 'Upload at least one photo of this item. Non-bucket listings have no catalog photo.';
  return '';
}

export const filterByCategory = (listings: Listing[], category: ProductCategory | '') =>
  category ? listings.filter(l => listingCategory(l) === category) : listings;

/** Marketplace group key: real buckets by canonical bucketId; non-bucket items by category + normalised title. */
export function marketplaceGroupKey(listing: Listing): string {
  const category = listingCategory(listing);
  if (category === 'bucket') return listing.bucketId;
  const title = (listing.itemTitle ?? listing.bucketName ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
  return `${category}:${title || listing.id}`;
}
