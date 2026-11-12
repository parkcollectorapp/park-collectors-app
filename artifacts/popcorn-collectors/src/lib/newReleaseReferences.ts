import { referenceCatalogItems, isReferenceNewRelease } from '@workspace/api-zod/reference-catalog';

export function upcomingReferenceReleases(now = new Date()) {
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now);
  const monthStart = `${today.slice(0, 7)}-01`;
  return referenceCatalogItems.filter(item => isReferenceNewRelease(item, monthStart));
}
