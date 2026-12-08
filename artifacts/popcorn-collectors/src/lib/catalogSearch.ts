import type { Bucket } from '@workspace/api-client-react';
import type { ReferenceCatalogItem } from './referenceCatalog';
import { catalogSearchTerms, normalizeCatalogSearch } from './catalogSearchTerms';

export type SearchableCatalogCategory = 'buckets' | ReferenceCatalogItem['category'];
export type CatalogSearchCategory = 'all' | SearchableCatalogCategory;

export interface CatalogSearchItem {
  key: string;
  id: string;
  category: SearchableCatalogCategory;
  categoryLabel: string;
  name: string;
  imageUrl: string | null;
  href: string;
  parks: string[];
  years: number[];
  searchText: string;
}

export interface CatalogSearchFilters {
  query: string;
  category: CatalogSearchCategory;
  park: string;
  year: string;
}

const categoryLabels: Record<SearchableCatalogCategory, string> = {
  buckets: 'Buckets',
  sippers: 'Sippers',
  pins: 'Pins',
  loungefly: 'Loungefly',
  ears: 'Ears',
  medallions: 'Medallions',
  'ice-cream-buckets': 'Ice Cream Buckets',
};

function unique(values: Array<string | number | null | undefined>): string[] {
  return [...new Set(values.map(value => String(value ?? '').trim()).filter(Boolean))];
}

function uniqueYears(values: Array<number | null | undefined>): number[] {
  return [...new Set(values.filter((value): value is number => Number.isInteger(value) && value! > 0))].sort((a, b) => b - a);
}

function searchableText(name: string, fields: Array<string | number | null | undefined>, aliasNames: string[] = []): string {
  return normalizeCatalogSearch([
    name,
    ...fields.map(value => String(value ?? '')),
    ...aliasNames.flatMap(aliasName => [aliasName, ...catalogSearchTerms(aliasName)]),
    ...catalogSearchTerms(name),
  ].join(' '));
}

export function buildCatalogSearchItems(buckets: Bucket[], references: ReferenceCatalogItem[]): CatalogSearchItem[] {
  const bucketItems: CatalogSearchItem[] = buckets.map(bucket => {
    const releases = bucket.releases ?? [];
    const parks = unique([
      ...releases.flatMap(release => [release.park, release.destination]),
      bucket.park,
      bucket.destination,
    ]);
    const years = uniqueYears([bucket.year, ...releases.map(release => release.year)]);
    return {
      key: `buckets:${bucket.id}`,
      id: bucket.id,
      category: 'buckets',
      categoryLabel: categoryLabels.buckets,
      name: bucket.name,
      imageUrl: bucket.imageUrl ?? releases.find(release => release.imageUrl)?.imageUrl ?? null,
      href: `/bucket/${encodeURIComponent(bucket.id)}`,
      parks,
      years,
      searchText: searchableText(bucket.name, [
        ...bucket.characters,
        ...bucket.seasons,
        ...bucket.festivals,
        bucket.destination,
        bucket.park,
        bucket.year,
        bucket.notes,
        ...releases.flatMap(release => [
          release.name,
          release.year,
          release.park,
          release.destination,
          release.notes,
          ...release.characters,
          ...release.seasons,
          ...release.festivals,
        ]),
      ], releases.map(release => release.name)),
    };
  });

  const referenceItems: CatalogSearchItem[] = references.map(item => ({
    key: `${item.category}:${item.id}`,
    id: item.id,
    category: item.category,
    categoryLabel: categoryLabels[item.category],
    name: item.name,
    imageUrl: item.imageUrl || null,
    href: `/catalog/${item.category}/${encodeURIComponent(item.id)}`,
    parks: unique([...item.resorts, item.location]),
    years: uniqueYears([item.year]),
    searchText: searchableText(item.name, [
      item.category,
      item.year,
      item.resorts.join(' '),
      item.location,
      item.notes,
      item.sourceTitle,
      ...(item.additionalSources ?? []).map(source => source.title),
    ]),
  }));

  return [...bucketItems, ...referenceItems];
}

function hasOneEditDifference(left: string, right: string): boolean {
  if (left === right) return true;
  if (Math.abs(left.length - right.length) > 1) return false;
  if (left.length === right.length) {
    const differences: number[] = [];
    for (let index = 0; index < left.length; index += 1) {
      if (left[index] !== right[index]) differences.push(index);
    }
    if (differences.length === 1) return true;
    return differences.length === 2 &&
      differences[1] === differences[0]! + 1 &&
      left[differences[0]!] === right[differences[1]!] &&
      left[differences[1]!] === right[differences[0]!];
  }

  const shorter = left.length < right.length ? left : right;
  const longer = left.length < right.length ? right : left;
  let shortIndex = 0;
  let longIndex = 0;
  let skipped = false;
  while (shortIndex < shorter.length && longIndex < longer.length) {
    if (shorter[shortIndex] === longer[longIndex]) {
      shortIndex += 1;
      longIndex += 1;
    } else if (skipped) {
      return false;
    } else {
      skipped = true;
      longIndex += 1;
    }
  }
  return true;
}

function tokenMatches(queryToken: string, indexedTokens: string[]): boolean {
  if (indexedTokens.some(token => token.includes(queryToken))) return true;
  if (queryToken.length < 5 || /^\d+$/.test(queryToken)) return false;
  return indexedTokens.some(token =>
    token.length >= 5 && !/^\d+$/.test(token) && hasOneEditDifference(queryToken, token),
  );
}

function matchRank(item: CatalogSearchItem, query: string): number | null {
  if (!query) return 0;
  const normalizedQuery = normalizeCatalogSearch(query);
  if (!normalizedQuery) return 0;
  const queryTokens = normalizedQuery.split(' ');
  const indexedTokens = item.searchText.split(' ');
  if (!queryTokens.every(token => tokenMatches(token, indexedTokens))) return null;
  const normalizedName = normalizeCatalogSearch(item.name);
  if (normalizedName === normalizedQuery) return 0;
  if (normalizedName.startsWith(normalizedQuery)) return 1;
  if (normalizedName.includes(normalizedQuery)) return 2;
  if (queryTokens.every(token => tokenMatches(token, normalizeCatalogSearch(item.name).split(' ')))) return 3;
  return 4;
}

export function searchCatalogItems(
  items: CatalogSearchItem[],
  filters: CatalogSearchFilters,
): CatalogSearchItem[] {
  const query = filters.query.trim();
  return items
    .map(item => ({ item, rank: matchRank(item, query) }))
    .filter(({ item, rank }) =>
      rank !== null &&
      (filters.category === 'all' || item.category === filters.category) &&
      (!filters.park || item.parks.includes(filters.park)) &&
      (!filters.year || item.years.includes(Number(filters.year))),
    )
    .sort((left, right) =>
      left.rank! - right.rank! ||
      left.item.categoryLabel.localeCompare(right.item.categoryLabel) ||
      left.item.name.localeCompare(right.item.name),
    )
    .map(({ item }) => item);
}
