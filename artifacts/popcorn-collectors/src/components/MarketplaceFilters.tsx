import { Filter, RotateCcw } from 'lucide-react';
import type { MarketplaceFilters as Filters, MarketplaceSort } from '@/lib/marketplaceSearch';

export function MarketplaceFilters({
  filters,
  conditions,
  parks,
  onChange,
  onClear,
}: {
  filters: Filters;
  conditions: string[];
  parks: string[];
  onChange: (patch: Partial<Filters>) => void;
  onClear: () => void;
}) {
  const active = Boolean(filters.minPrice || filters.maxPrice || filters.condition || filters.park || filters.sort !== 'newest');
  return (
    <fieldset className="marketplace-filters surface" data-testid="group-marketplace-filters">
      <legend><Filter size={15} aria-hidden="true" /> Filter and sort</legend>
      <label>
        Minimum price
        <input
          type="number"
          min="0"
          step="0.01"
          inputMode="decimal"
          placeholder="No minimum"
          value={filters.minPrice}
          onChange={event => onChange({ minPrice: event.target.value })}
          data-testid="input-marketplace-min-price"
        />
      </label>
      <label>
        Maximum price
        <input
          type="number"
          min="0"
          step="0.01"
          inputMode="decimal"
          placeholder="No maximum"
          value={filters.maxPrice}
          onChange={event => onChange({ maxPrice: event.target.value })}
          data-testid="input-marketplace-max-price"
        />
      </label>
      <label>
        Condition
        <select value={filters.condition} onChange={event => onChange({ condition: event.target.value })} data-testid="select-marketplace-condition">
          <option value="">Any condition</option>
          {conditions.map(condition => <option key={condition} value={condition}>{condition}</option>)}
        </select>
      </label>
      <label>
        Park
        <select value={filters.park} onChange={event => onChange({ park: event.target.value })} data-testid="select-marketplace-park">
          <option value="">All parks</option>
          {parks.map(park => <option key={park} value={park}>{park}</option>)}
        </select>
      </label>
      <label className="marketplace-sort">
        Sort by
        <select value={filters.sort} onChange={event => onChange({ sort: event.target.value as MarketplaceSort })} data-testid="select-marketplace-sort">
          <option value="newest">Newest first</option>
          <option value="price-low">Price: low to high</option>
          <option value="price-high">Price: high to low</option>
        </select>
      </label>
      {active && <button type="button" className="button-quiet marketplace-clear-filters" onClick={onClear} data-testid="button-clear-marketplace-filters">
        <RotateCcw size={14} aria-hidden="true" /> Clear filters
      </button>}
    </fieldset>
  );
}
