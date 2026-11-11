import { referenceCatalogItems } from './referenceCatalog';

export function upcomingReferenceReleases(now = new Date()) {
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now);
  const monthStart = `${today.slice(0, 7)}-01`;
  return referenceCatalogItems.filter(item =>
    item.releaseStatus === 'announced' ? !item.releaseDate || item.releaseDate >= monthStart
      : item.releaseStatus === 'available' && (item.releaseDate ?? item.reportedOn) >= monthStart);
}
