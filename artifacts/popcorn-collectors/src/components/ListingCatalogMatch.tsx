import { useMemo } from 'react';
import { useGetReferenceCatalogAdditions, type ListingInput } from '@workspace/api-client-react';
import { referenceCatalogWithAdditions } from '@/lib/referenceCatalog';
import { matchesReferenceParkBrand, type ParkBrand } from '@/lib/parkBrandFilter';
import { CatalogImageSelect } from './CatalogImageSelect';

const categories: Record<string, string> = {
  pin: 'pins', sipper: 'sippers', loungefly: 'loungefly', ears: 'ears', medallion: 'medallions',
};

export function ListingCatalogMatch({ form, onChange, parkBrand = 'all' }: { form: ListingInput; onChange: (form: ListingInput) => void; parkBrand?: ParkBrand }) {
  const additions = useGetReferenceCatalogAdditions();
  const items = useMemo(() => referenceCatalogWithAdditions(additions.data)
    .filter(i => i.category === categories[form.productCategory ?? 'bucket'] && matchesReferenceParkBrand(i, parkBrand)),
  [additions.data, form.productCategory, parkBrand]);
  return <>
    <CatalogImageSelect
      label="Catalog item for wishlist alerts"
      options={items}
      value={form.referenceItemId ?? ''}
      placeholder="Choose a catalog item"
      testId="select-listing-catalog-match"
      onChange={id => {
        const item = items.find(i => i.id === id);
        onChange({ ...form, referenceItemId: item?.id ?? null, itemTitle: item?.name ?? '', listingTitle: null });
      }}
    />
    <span className="listing-fee-preview">{additions.isLoading ? 'Loading owner-approved catalog additions…' : 'Choose the exact catalog item to notify members who want it once your listing is approved. For an item not shown here, choose “Enter an uncataloged item.”'}</span>
  </>;
}
