import type { Listing, ListingInput } from '@workspace/api-client-react';

export const productCategories = ['bucket', 'sipper', 'pin', 'loungefly', 'medallion', 'ears', 'ice-cream-bucket'] as const;
export type ProductCategory = typeof productCategories[number];
export const categoryLabels: Record<ProductCategory, string> = {
  bucket: 'Popcorn Bucket', sipper: 'Sippers', pin: 'Pins', loungefly: 'Loungefly', medallion: 'Medallions', ears: 'Ears', 'ice-cream-bucket': 'Ice Cream Buckets',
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
  return { bucketId, type: 'sale', price: 0, shippingPrice: 0, condition: '', notes: '', photoSource: 'upload', photoIds: [], productCategory: 'bucket', quantityAvailable: 1, bundleEligible: true, listingTitle: null };
}

export function listingDisplayTitle(listing: Pick<Listing, 'bucketName' | 'listingTitle'>): string {
  return listing.listingTitle?.trim() || listing.bucketName;
}

/** Builds a form from a listing. Never carries the listing/order ID, so duplicating always creates a fresh listing. */
export function listingToInput(listing: Listing, mode: 'edit' | 'duplicate' = 'duplicate'): CategorizedInput {
  const category = listingCategory(listing);
  const bucket = category === 'bucket' && !listing.bucketId.startsWith('item-');
  return {
    bucketId: bucket ? listing.bucketId : '', type: listing.type, price: listing.price, shippingPrice: 0,
    sellerZip: listing.sellerZip, packageWeightOz: listing.packageWeightOz, condition: listing.condition, notes: listing.notes,
    photoSource: 'upload', photoIds: [...(listing.photoIds ?? [])],
    listingTitle: listing.listingTitle ?? null,
    productCategory: category, itemTitle: bucket ? undefined : (listing as CategorizedListing).itemTitle ?? listing.bucketName,
    referenceItemId: bucket ? null : listing.referenceItemId ?? null,
    saleUnit: listing.saleUnit ?? 'single', itemCount: listing.itemCount ?? 1,
    quantityAvailable: Math.max(1, Math.min(1000, Math.trunc(listing.quantityAvailable ?? 1) || 1)),
    bundleEligible: listing.bundleEligible !== false,
    // Edits carry the optimistic-edit token; duplicates are fresh listings and must not.
    ...(mode === 'edit' && listing.inventoryVersion != null ? { inventoryVersion: listing.inventoryVersion } : {}),
  };
}

/** Retains catalog identity data for buckets, but requires seller-uploaded listing photos. */
export function normaliseListingInput(input: CategorizedInput): CategorizedInput {
  const form: CategorizedInput = {
    ...input,
    listingTitle: input.listingTitle?.trim() || null,
    photoSource: 'upload',
    quantityAvailable: Math.max(1, Math.min(1000, Math.trunc(input.quantityAvailable ?? 1) || 1)),
    bundleEligible: input.bundleEligible !== false,
  };
  if (isBucketCategory(form.productCategory)) {
    if (form.bucketId) { const { itemTitle: _drop, ...rest } = form; void _drop; return { ...rest, productCategory: 'bucket', referenceItemId: null }; }
    return { ...form, productCategory: 'bucket', bucketId: '', itemTitle: (form.itemTitle ?? '').trim(), referenceItemId: null };
  }
  return { ...form, bucketId: '', itemTitle: (form.itemTitle ?? '').trim() };
}

export function validateCategory(form: CategorizedInput): string {
  if (isBucketCategory(form.productCategory)) {
    if (!form.bucketId && !(form.itemTitle ?? '').trim()) return 'Choose a bucket from the catalog or enter an item title.';
  } else {
    const title = (form.itemTitle ?? '').trim();
    if (!title) return 'Give this item a title.';
    if (title.length > 200) return 'Keep the item title to 200 characters or fewer.';
  }
  if (!form.photoIds?.length) return 'Upload at least one photo of the actual item.';
  return '';
}

export const filterByCategory = (listings: Listing[], category: ProductCategory | '') =>
  category ? listings.filter(l => listingCategory(l) === category) : listings;

/** Marketplace group key: catalog buckets by ID; uncataloged items by category + normalized title. */
export function marketplaceGroupKey(listing: Listing): string {
  const category = listingCategory(listing);
  if (category === 'bucket') {
    if (!listing.bucketId.startsWith('item-')) return listing.bucketId;
    const title = (listing.itemTitle ?? listing.bucketName ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
    return `bucket:${title || listing.id}`;
  }
  const title = (listing.itemTitle ?? listing.bucketName ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
  return `${category}:${title || listing.id}`;
}
