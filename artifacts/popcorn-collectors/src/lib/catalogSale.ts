import { referenceItemById, type ReferenceCategory } from './referenceCatalog';
import { blankListingInput, type ProductCategory } from './listingCategories';

const saleCategories: Record<ReferenceCategory, ProductCategory> = {
  sippers: 'sipper', pins: 'pin', loungefly: 'loungefly', ears: 'ears', medallions: 'medallion', 'ice-cream-buckets': 'ice-cream-bucket',
};

export function referenceSalePath(itemId: string) {
  return `/listings?referenceItemId=${encodeURIComponent(itemId)}`;
}

export function referenceSaleInput(itemId: string) {
  const item = referenceItemById.get(itemId);
  return item ? {
    ...blankListingInput(),
    productCategory: saleCategories[item.category],
    itemTitle: item.name,
    referenceItemId: item.id,
    photoSource: 'upload' as const,
  } : null;
}
