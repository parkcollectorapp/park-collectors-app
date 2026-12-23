import type { Bucket } from '@workspace/api-client-react';
import { usThemeParkLocations } from '@workspace/api-zod/reference-catalog';
import { catalogBrowseCharacters } from './catalogBrowseCharacters';
import { catalogSearchTerms, normalizeCatalogSearch } from './catalogSearchTerms';
import { matchesParkBrand, type ParkBrand } from './parkBrandFilter';

export type CatalogFilters = { year: string; destination: string; park: string; character: string; season: string; festival: string };

export function catalogOptions(buckets: Bucket[], key: keyof CatalogFilters): string[] {
  const field = key === 'character' ? 'characters' : key === 'season' ? 'seasons' : key === 'festival' ? 'festivals' : key;
  const options = buckets.flatMap(bucket => bucket.releases.flatMap(release => {
    if (key === 'character') return catalogBrowseCharacters({ name: `${bucket.name} ${release.name}`, characters: release.characters });
    const value = release[field];
    return Array.isArray(value) ? value : value == null ? [] : [String(value)];
  })).filter(Boolean);
  if (key === 'park') options.push(...usThemeParkLocations);
  return [...new Set(options)].sort();
}

export function matchesCatalog(bucket: Bucket, search: string, filters: CatalogFilters, parkBrand: ParkBrand = 'all'): boolean {
  const query = normalizeCatalogSearch(search);
  const releaseYearQuery = /^\d{4}$/.test(query) ? query : '';
  const text = normalizeCatalogSearch([bucket.name, ...catalogSearchTerms(bucket.name), ...bucket.characters,
    ...catalogBrowseCharacters(bucket), ...bucket.releases.flatMap(release => [
      release.name, release.year, release.park, release.destination, release.notes,
      ...catalogSearchTerms(release.name),
      ...release.characters, ...catalogBrowseCharacters(release), ...release.seasons, ...release.festivals,
    ])].join(' '));
  const textMatches = query.split(' ').every(token => text.includes(token));
  return (Boolean(releaseYearQuery) || textMatches) && bucket.releases.some(release =>
    (!releaseYearQuery || String(release.year) === releaseYearQuery) &&
    (!filters.year || String(release.year) === filters.year) &&
    matchesParkBrand([release.destination, release.park], parkBrand) &&
    (!filters.destination || release.destination === filters.destination) &&
    (!filters.park || release.park === filters.park) &&
    (!filters.character || catalogBrowseCharacters({ name: `${bucket.name} ${release.name}`, characters: release.characters }).includes(filters.character)) &&
    (!filters.season || release.seasons.includes(filters.season)) &&
    (!filters.festival || release.festivals.includes(filters.festival))
  );
}
