import { useMemo } from 'react';
import { useGetReferenceCatalogAdditions, type ListingInput } from '@workspace/api-client-react';
import { referenceCatalogWithAdditions } from '@/lib/referenceCatalog';
import { matchesReferenceParkBrand, type ParkBrand } from '@/lib/parkBrandFilter';

const categories: Record<string, string> = {
  pin: 'pins', sipper: 'sippers', loungefly: 'loungefly', ears: 'ears', medallion: 'medallions',
};

export function ListingCatalogMatch({ form, onChange, parkBrand = 'all' }: { form: ListingInput; onChange: (form: ListingInput) => void; parkBrand?: ParkBrand }) {
  const additions = useGetReferenceCatalogAdditions();
  const items = useMemo(() => referenceCatalogWithAdditions(additions.data)
    .filter(i => i.category === categories[form.productCategory ?? 'bucket'] && matchesReferenceParkBrand(i, parkBrand)),
  [additions.data, form.productCategory, parkBrand]);
  return <label>Catalog item for wishlist alerts
    <select className="input-night" data-testid="select-listing-catalog-match" value={form.referenceItemId ?? ''} onChange={e => {
      const item = items.find(i => i.id === e.target.value);
      onChange({ ...form, referenceItemId: item?.id ?? null, itemTitle: item?.name ?? '' });
    }}>
      <option value="">Choose a catalog item</option>
      {items.map(item => <option key={item.id} value={item.id}>{item.name}{item.year ? ` (${item.year})` : ''}</option>)}
    </select>
    <span className="listing-fee-preview">{additions.isLoading ? 'Loading owner-approved catalog additions…' : 'Choose the exact catalog item to notify members who want it once your listing is approved. For an item not shown here, choose “Enter an uncataloged item.”'}</span>
  </label>;
}
