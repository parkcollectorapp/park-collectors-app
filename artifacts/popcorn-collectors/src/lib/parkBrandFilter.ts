import type { Bucket } from '@workspace/api-client-react';
import type { ReferenceCatalogItem } from './referenceCatalog';

export const parkBrands = [
  { value: 'all', label: 'All parks' },
  { value: 'disney', label: 'Disney' },
  { value: 'universal', label: 'Universal' },
  { value: 'seaworld', label: 'Sea World' },
  { value: 'dollywood', label: 'Dollywood' },
] as const;

export const otherParkBrand = { value: 'other', label: 'Other parks' } as const;
export type ParkBrand = typeof parkBrands[number]['value'] | typeof otherParkBrand.value;

const namedBrands = ['disney', 'universal', 'seaworld', 'dollywood'] as const;

export function matchesParkBrand(values: Array<string | null | undefined>, brand: ParkBrand): boolean {
  if (brand === 'all') return true;
  const location = values.filter(Boolean).join(' ').toLowerCase().replace(/[\s_-]/g, '');
  if (!location) return false;
  if (brand === 'other') return !namedBrands.some(named => location.includes(named));
  if (brand === 'seaworld') return location.includes('seaworld');
  return location.includes(brand);
}

export function matchesBucketParkBrand(bucket: Bucket, brand: ParkBrand): boolean {
  return matchesParkBrand([bucket.destination, bucket.park], brand);
}

export function matchesReferenceParkBrand(item: ReferenceCatalogItem, brand: ParkBrand): boolean {
  return matchesParkBrand([...item.resorts, item.location], brand);
}
