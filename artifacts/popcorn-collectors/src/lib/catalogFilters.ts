import type { Bucket } from '@workspace/api-client-react';
import { catalogBrowseCharacters } from './catalogBrowseCharacters';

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
  const text = [bucket.name, ...bucket.releases.flatMap(release => [
    release.name, release.year, release.park, release.destination, release.notes,
    ...release.characters, ...release.seasons, ...release.festivals,
  ])].join(' ').toLowerCase();
  return text.includes(search.toLowerCase()) && bucket.releases.some(release =>
    (!filters.year || String(release.year) === filters.year) &&
    (!filters.destination || release.destination === filters.destination) &&
    (!filters.park || release.park === filters.park) &&
    (!filters.character || catalogBrowseCharacters({ name: `${bucket.name} ${release.name}`, characters: release.characters }).includes(filters.character)) &&
    (!filters.season || release.seasons.includes(filters.season)) &&
    (!filters.festival || release.festivals.includes(filters.festival))
  );
}
