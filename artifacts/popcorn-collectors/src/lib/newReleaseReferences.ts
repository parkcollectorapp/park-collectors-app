import type { DynamicReferenceCatalogItem } from '@workspace/api-client-react';
import { isReferenceNewRelease } from '@workspace/api-zod/reference-catalog';
import { referenceCatalogWithAdditions } from './referenceCatalog';

export function upcomingReferenceReleases(now = new Date(), additions?: DynamicReferenceCatalogItem[]) {
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now);
  const monthStart = `${today.slice(0, 7)}-01`;
  return referenceCatalogWithAdditions(additions).filter(item => isReferenceNewRelease(item, monthStart));
}
