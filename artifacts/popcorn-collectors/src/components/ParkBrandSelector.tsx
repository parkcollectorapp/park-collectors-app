import { parkBrands, type ParkBrand } from '@/lib/parkBrandFilter';

export function ParkBrandSelector({ value, onChange }: {
  value: ParkBrand;
  onChange: (brand: ParkBrand) => void;
}) {
  return <div className="park-brand-selector surface" role="group" aria-label="Choose a park brand" data-testid="park-brand-selector">
    <span className="park-brand-selector-label">Browse parks</span>
    <div className="park-brand-selector-options">
      {parkBrands.map(brand => (
        <button key={brand.value} type="button" className={`ref-chip ${value === brand.value ? 'active' : ''}`}
          aria-pressed={value === brand.value} onClick={() => onChange(brand.value)}
          data-testid={`button-park-brand-${brand.value}`}>
          {brand.label}
        </button>
      ))}
    </div>
  </div>;
}
