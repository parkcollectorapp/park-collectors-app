import { categoryLabels, productCategories, type ProductCategory } from '@/lib/listingCategories';

export function ListingProductCategorySelect({
  value,
  onChange,
}: {
  value: ProductCategory;
  onChange: (category: ProductCategory) => void;
}) {
  return (
    <label>
      What are you listing?
      <select
        className="input-night"
        data-testid="select-listing-category"
        value={value}
        onChange={event => onChange(event.target.value as ProductCategory)}
      >
        {productCategories.map(category => (
          <option key={category} value={category}>{categoryLabels[category]}</option>
        ))}
      </select>
    </label>
  );
}
