import type { DynamicReferenceCatalogItem } from "@workspace/api-client-react";
import { referenceCatalogItems, referenceItemById, type ReferenceCatalogItem as CatalogItem } from "@workspace/api-zod/reference-catalog";

export {
  referenceCatalogItems, referenceCatalogAsOf, referenceItemsFor, referenceItemById, usThemeParkLocations,
  type ReferenceCategory, type ReferenceCatalogItem,
} from '@workspace/api-zod/reference-catalog';

function dateOnly(value: string | Date | null | undefined): string | null {
  if (!value) return null;
  return value instanceof Date ? value.toISOString().slice(0, 10) : value.slice(0, 10);
}

export function dynamicReferenceItem(item: DynamicReferenceCatalogItem): CatalogItem {
  return {
    ...item,
    releaseDate: dateOnly(item.releaseDate),
    reportedOn: dateOnly(item.reportedOn) ?? "",
  };
}

export function referenceCatalogWithAdditions(additions?: DynamicReferenceCatalogItem[]): CatalogItem[] {
  const byId = new Map<string, CatalogItem>(referenceCatalogItems.map(item => [item.id, item]));
  for (const item of additions ?? []) byId.set(item.id, dynamicReferenceItem(item));
  return [...byId.values()];
}

export function findReferenceCatalogItem(itemId: string, additions?: DynamicReferenceCatalogItem[]): CatalogItem | undefined {
  const dynamic = additions?.find(item => item.id === itemId);
  return dynamic ? dynamicReferenceItem(dynamic) : referenceItemById.get(itemId);
}
