import type { Bucket } from '@workspace/api-client-react';
import { catalogBrowseCharacters } from './catalogBrowseCharacters';
import { catalogSearchTerms, normalizeCatalogSearch } from './catalogSearchTerms';

export type CatalogFilters = { year: string; destination: string; park: string; character: string; season: string; festival: string };

export function catalogOptions(buckets: Bucket[], key: keyof CatalogFilters): string[] {
  const field = key === 'character' ? 'characters' : key === 'season' ? 'seasons' : key === 'festival' ? 'festivals' : key;
  return [...new Set(buckets.flatMap(bucket => bucket.releases.flatMap(release => {
    if (key === 'character') return catalogBrowseCharacters({ name: `${bucket.name} ${release.name}`, characters: release.characters });
    const value = release[field];
    return Array.isArray(value) ? value : value == null ? [] : [String(value)];
  })).filter(Boolean))].sort();
}

export function matchesCatalog(bucket: Bucket, search: string, filters: CatalogFilters): boolean {
  const query = normalizeCatalogSearch(search);
  const releaseYearQuery = /^\d{4}$/.test(query) ? query : '';
  const text = normalizeCatalogSearch([bucket.name, ...catalogSearchTerms(bucket.name), ...bucket.characters,
    ...catalogBrowseCharacters(bucket), ...bucket.releases.flatMap(release => [
      release.name, release.year, release.park, release.destination, release.notes,
      ...catalogSearchTerms(release.name),
      ...release.characters, ...catalogBrowseCharacters(release), ...release.seasons, ...release.festivals,
    ])].join(' '));
  return (Boolean(releaseYearQuery) || text.includes(query)) && bucket.releases.some(release =>
    (!releaseYearQuery || String(release.year) === releaseYearQuery) &&
    (!filters.year || String(release.year) === filters.year) &&
    (!filters.destination || release.destination === filters.destination) &&
    (!filters.park || release.park === filters.park) &&
    (!filters.character || catalogBrowseCharacters({ name: `${bucket.name} ${release.name}`, characters: release.characters }).includes(filters.character)) &&
    (!filters.season || release.seasons.includes(filters.season)) &&
    (!filters.festival || release.festivals.includes(filters.festival))
  );
}
