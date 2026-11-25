import type { Bucket } from '@workspace/api-client-react';
import { matchesCatalog, type CatalogFilters } from '@/lib/catalogFilters';
import type { ParkBrand } from '@/lib/parkBrandFilter';
import './catalog-character-groups.css';

export function CatalogQuickBrowse({ buckets, search, filters, onChange, parkBrand = 'all' }: {
  buckets: Bucket[];
  search: string;
  filters: CatalogFilters;
  onChange: (character: string) => void;
  parkBrand?: ParkBrand;
}) {
  return <div className="catalog-quick-browse" role="group" aria-label="Quick browse bucket characters">
    {[
      { label: 'All buckets', character: '' },
      { label: 'Mickey Mouse', character: 'Mickey Mouse' },
      { label: 'Star Wars', character: 'Star Wars' },
    ].map(({ label, character }) => {
      const count = buckets.filter(bucket => matchesCatalog(bucket, search, { ...filters, character }, parkBrand)).length;
      const active = filters.character === character;
      return <button key={label} type="button" className={active ? 'button-gold' : 'button-quiet'}
        aria-pressed={active} onClick={() => onChange(character)}>
        {label} <span className="catalog-quick-count">{count}</span>
      </button>;
    })}
  </div>;
}
