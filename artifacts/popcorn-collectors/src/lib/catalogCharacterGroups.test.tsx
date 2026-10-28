import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Bucket } from '@workspace/api-client-react';
import { catalogCharacterGroups } from './catalogCharacterGroups';
import { catalogOptions, matchesCatalog, type CatalogFilters } from './catalogFilters';
import { CatalogCharacterGroups } from '@/components/CatalogCharacterGroups';

const filters: CatalogFilters = { year: '', destination: '', park: '', character: '', season: '', festival: '' };
const makeBucket = (id: string, name: string, characters: string[]): Bucket => ({
  id, name, characters,
  releases: [{ id, name, year: 2025, destination: 'Walt Disney World', park: 'EPCOT',
    notes: '', characters, seasons: ['Spring'], festivals: ['Flower & Garden'] }],
} as Bucket);

describe('catalog character browsing', () => {
  const stitch = makeBucket('1', 'Stitch & Angel', ['Stitch', 'Angel']);
  const figment = makeBucket('2', 'Figment', ['Figment']);
  const other = makeBucket('3', 'Festival Tin', []);

  it('groups alphabetically, keeps untagged designs last, and shows every design exactly once', () => {
    const groups = catalogCharacterGroups([stitch, other, figment]);
    expect(groups.map(group => group.character)).toEqual(['Figment', 'Stitch', 'Other designs']);
    expect(groups.flatMap(group => group.buckets.map(bucket => bucket.id))).toHaveLength(3);
    expect(stitch.characters).toEqual(['Stitch', 'Angel']);
  });

  it('supports secondary characters and tags preserved on later releases', () => {
    const releaseTagged = { ...other, releases: [{ ...other.releases[0], characters: ['Mickey Mouse'] }] };
    expect(catalogCharacterGroups([releaseTagged])[0].character).toBe('Mickey Mouse');
    expect(catalogCharacterGroups([stitch], 'Angel')[0].character).toBe('Angel');
    expect(matchesCatalog(stitch, '', { ...filters, character: 'Angel' })).toBe(true);
  });

  it('retains text search and all six combinable release filters before grouping', () => {
    const chosen: CatalogFilters = { year: '2025', destination: 'Walt Disney World', park: 'EPCOT',
      character: 'Figment', season: 'Spring', festival: 'Flower & Garden' };
    const matching = [stitch, figment, other].filter(bucket => matchesCatalog(bucket, 'figment', chosen));
    expect(catalogCharacterGroups(matching, chosen.character)[0].buckets.map(bucket => bucket.id)).toEqual(['2']);
    for (const key of Object.keys(chosen) as (keyof CatalogFilters)[]) {
      expect(catalogOptions([figment], key)).toContain(chosen[key]);
      expect(matchesCatalog(figment, '', { ...filters, [key]: 'not a matching value' })).toBe(false);
    }
    expect(catalogCharacterGroups([])).toEqual([]);
  });

  it('renders named sections, counts and the existing card content', () => {
    const html = renderToStaticMarkup(<CatalogCharacterGroups buckets={[figment, other]} selectedCharacter="">
      {bucket => <article key={bucket.id}>{bucket.name}</article>}
    </CatalogCharacterGroups>);
    expect(html).toContain('aria-label="Figment buckets"');
    expect(html).toContain('aria-label="Other designs buckets"');
    expect(html).toContain('1 bucket');
    expect(html).toContain('<article>Figment</article>');
  });
});
