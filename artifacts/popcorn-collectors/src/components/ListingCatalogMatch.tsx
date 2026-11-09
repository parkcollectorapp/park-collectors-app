import type { ListingInput } from '@workspace/api-client-react';
import { referenceCatalogItems } from '@/lib/referenceCatalog';

const categories: Record<string, string> = {
  pin: 'pins', sipper: 'sippers', loungefly: 'loungefly', ears: 'ears', medallion: 'medallions',
};

export function ListingCatalogMatch({ form, onChange }: { form: ListingInput; onChange: (form: ListingInput) => void }) {
  const items = referenceCatalogItems.filter(i => i.category === categories[form.productCategory ?? 'bucket']);
  return <label>Catalog item for wishlist alerts
    <select className="input-night" data-testid="select-listing-catalog-match" value={form.referenceItemId ?? ''} onChange={e => {
      const item = items.find(i => i.id === e.target.value);
      onChange({ ...form, referenceItemId: item?.id ?? null, ...(item ? { itemTitle: item.name } : {}) });
    }}>
      <option value="">Choose a matching item, or leave unlinked</option>
      {items.map(item => <option key={item.id} value={item.id}>{item.name}{item.year ? ` (${item.year})` : ''}</option>)}
    </select>
    <span className="listing-fee-preview">Choose the exact catalog item to notify members who want it once your listing is approved. Unlinked items only match an unambiguous, exact catalog title.</span>
  </label>;
}
