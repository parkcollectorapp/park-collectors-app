import type { ListingInputProductCategory } from '@workspace/api-client-react';

export const listingConditionOptions = [
  'New w tags',
  'New without tags',
  'Great — small scratches',
  'Good — modestly used',
  'Okay — used a lot',
] as const;

const LANYARD_SUFFIX = /\s+·\s+Lanyard:\s+(Included|Not included)$/i;

export function splitListingCondition(value: string): { condition: string; lanyardIncluded: boolean } {
  const match = value.match(LANYARD_SUFFIX);
  return {
    condition: value.replace(LANYARD_SUFFIX, '').trim(),
    lanyardIncluded: match?.[1]?.toLowerCase() === 'included',
  };
}

export function storeListingCondition(
  condition: string,
  category: ListingInputProductCategory | undefined,
  lanyardIncluded: boolean,
): string {
  const cleanCondition = condition.trim();
  if (!cleanCondition || category !== 'bucket') return cleanCondition;
  return `${cleanCondition} · Lanyard: ${lanyardIncluded ? 'Included' : 'Not included'}`;
}
