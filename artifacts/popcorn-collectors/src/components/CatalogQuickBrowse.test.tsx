import { useState } from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import type { Bucket } from '@workspace/api-client-react';
import { CatalogQuickBrowse } from './CatalogQuickBrowse';
import { matchesCatalog, catalogOptions, type CatalogFilters } from '@/lib/catalogFilters';
import { catalogCharacterGroups } from '@/lib/catalogCharacterGroups';

const blank: CatalogFilters = { year: '', destination: '', park: '', character: '', season: '', festival: '' };
const bucket = (name: string, characters: string[] = [], year = 2026): Bucket => ({
  id: name, name, characters, releases: [{ id: name, name, year, destination: 'Disneyland',
    park: 'Disneyland Park', characters, seasons: ['Christmas'], festivals: [] }],
} as unknown as Bucket);
const items = [
  bucket('Haunted Mansion Hatbox Ghost Mickey', ['Hatbox Ghost', 'Ghost Mickey']),
  bucket('Mickey Train Light-Up', ['Mickey', 'Pluto']),
  bucket('Star Wars TIE Fighter'),
  bucket('Jabba’s Sail Barge Light-Up', ['Up']),
  bucket('BDX Droid'),
  bucket('Figment', ['Figment']),
];

describe('bucket quick browsing', () => {
  it('groups all Mickey titles together without changing original tags or duplicating designs', () => {
    const groups = catalogCharacterGroups(items);
    expect(groups.find(group => group.character === 'Mickey Mouse')?.buckets).toHaveLength(2);
    expect(groups.flatMap(group => group.buckets)).toHaveLength(items.length);
    expect(items[0].characters).toEqual(['Hatbox Ghost', 'Ghost Mickey']);
    expect(catalogOptions(items, 'character')).toContain('Mickey Mouse');
    expect(catalogOptions(items, 'character')).not.toContain('Mickey');
    expect(catalogOptions(items, 'character')).toContain('Star Wars');
  });

  it('finds Star Wars characters, droids, vehicles and untagged records, not unrelated designs', () => {
    const names = ['Star Wars AT-AT', 'Star Wars TIE Fighter', 'R2-D2', 'BB-8', 'Darth Vader Helmet',
      'Han Solo in Carbonite', 'Millennium Falcon', 'MSE-6 Mouse Droid', 'Droid Parts Light-Up',
      'Jabba the Hutt Talking', 'Salvaged Stormtrooper Helmet', 'Death Star', 'Salvaged Clone Trooper Helmet',
      'Salvaged Protocol Droid', "Jabba's Sail Barge Light-Up", 'BDX Droid'];
    for (const name of names) {
      expect(matchesCatalog(bucket(name), '', { ...blank, character: 'Star Wars' }), name).toBe(true);
    }
    expect(matchesCatalog(items[5], '', { ...blank, character: 'Star Wars' })).toBe(false);
    expect(catalogCharacterGroups(items, 'Star Wars').find(group => group.character === 'Star Wars')?.buckets).toHaveLength(3);
  });

  it('uses the design title as well as release titles and preserves combined release filters', () => {
    const design = { ...bucket('Mickey Mouse', []), releases: bucket('Holiday design', []).releases };
    expect(matchesCatalog(design, '', { ...blank, character: 'Mickey Mouse' })).toBe(true);
    expect(matchesCatalog(items[2], 'fighter', { ...blank, character: 'Star Wars', year: '2026', park: 'Disneyland Park', destination: 'Disneyland', season: 'Christmas' })).toBe(true);
    expect(matchesCatalog(items[2], '', { ...blank, character: 'Star Wars', year: '2025' })).toBe(false);
  });

  it('keeps Jabba and BDX-Droid in their own character groups while retaining Star Wars browsing', () => {
    const corrected = [
      bucket('Jabba the Hutt Talking', ['Jabba the Hutt', 'Star Wars']),
      bucket('BDX Droid', ['BDX-Droid', 'Star Wars']),
    ];
    expect(catalogCharacterGroups(corrected).map(group => group.character)).toEqual(['BDX-Droid', 'Jabba the Hutt']);
    expect(catalogCharacterGroups(corrected, 'Star Wars').map(group => group.character)).toEqual(['Star Wars']);
    for (const item of corrected) {
      expect(matchesCatalog(item, '', { ...blank, character: 'Star Wars' })).toBe(true);
      expect(matchesCatalog(item, '', { ...blank, character: item.characters[0] })).toBe(true);
      expect(catalogOptions(corrected, 'character')).toContain(item.characters[0]);
    }
  });

  it('keeps Han Solo in his own group with Star Wars, park and year searches', () => {
    const item = bucket('Han Solo in Carbonite', ['Han Solo', 'Star Wars']);
    item.releases[0].year = 2015;
    item.releases[0].park = "Disney's Hollywood Studios";
    expect(catalogCharacterGroups([item])[0].character).toBe('Han Solo');
    expect(catalogCharacterGroups([item], 'Star Wars')[0].character).toBe('Star Wars');
    for (const query of ['han solo', 'star wars', 'hollywood studios', '2015']) {
      expect(matchesCatalog(item, query, blank)).toBe(true);
    }
    expect(matchesCatalog(item, '', { ...blank, character: 'Han Solo' })).toBe(true);
    expect(matchesCatalog(item, '', { ...blank, character: 'Star Wars' })).toBe(true);
  });

  it('keeps MSE-6 Mouse Droid in its own group and includes it in Star Wars browsing and search', () => {
    const item = bucket('MSE-6 Mouse Droid', ['MSE-6 Mouse Droid', 'Star Wars']);
    expect(catalogCharacterGroups([item])[0].character).toBe('MSE-6 Mouse Droid');
    expect(catalogCharacterGroups([item], 'Star Wars')[0].character).toBe('Star Wars');
    expect(matchesCatalog(item, 'star wars', blank)).toBe(true);
    expect(matchesCatalog(item, '', { ...blank, character: 'Star Wars' })).toBe(true);
    expect(matchesCatalog(item, '', { ...blank, character: 'MSE-6 Mouse Droid' })).toBe(true);
    expect(catalogOptions([item], 'character')).toContain('MSE-6 Mouse Droid');
  });

  it('keeps TIE Fighter in its own group and includes it in Star Wars browsing and search', () => {
    const item = bucket('Star Wars TIE Fighter', ['TIE Fighter', 'Star Wars']);
    expect(catalogCharacterGroups([item])[0].character).toBe('TIE Fighter');
    expect(catalogCharacterGroups([item], 'Star Wars')[0].character).toBe('Star Wars');
    expect(matchesCatalog(item, 'star wars', blank)).toBe(true);
    expect(matchesCatalog(item, '', { ...blank, character: 'Star Wars' })).toBe(true);
    expect(matchesCatalog(item, '', { ...blank, character: 'TIE Fighter' })).toBe(true);
    expect(catalogOptions([item], 'character')).toEqual(['Star Wars', 'TIE Fighter']);
  });

  it('keeps Tauntaun in its own group and includes it in Star Wars and May 4th searches', () => {
    const item = bucket('Tauntaun', ['Tauntaun', 'Star Wars']);
    item.releases[0].notes = 'Season of the Force release. Star Wars / May 4th.';
    expect(catalogCharacterGroups([item])[0].character).toBe('Tauntaun');
    expect(catalogCharacterGroups([item], 'Star Wars')[0].character).toBe('Star Wars');
    for (const search of ['star wars', 'May 4th']) {
      expect(matchesCatalog(item, search, blank)).toBe(true);
    }
    expect(matchesCatalog(item, 'May 4th', { ...blank, character: 'Star Wars' })).toBe(true);
  });

  it.each(['AT-AT', 'Salvaged Protocol Droid'])('keeps %s separate and searchable by Star Wars and May 4th', character => {
    const item = bucket(character, [character, 'Star Wars']);
    item.releases[0].notes = 'Star Wars / May 4th.';
    expect(catalogCharacterGroups([item])[0].character).toBe(character);
    expect(catalogCharacterGroups([item], 'Star Wars')[0].character).toBe('Star Wars');
    expect(catalogOptions([item], 'character')).toContain(character);
    for (const search of ['star wars', 'may 4th']) {
      expect(matchesCatalog(item, search, blank)).toBe(true);
      expect(matchesCatalog(item, search, { ...blank, character })).toBe(true);
      expect(matchesCatalog(item, search, { ...blank, character: 'Star Wars' })).toBe(true);
    }
  });

  it('keeps Salvaged Clone Trooper Helmet separate and searchable by franchise, helmets, and May 4th', () => {
    const character = 'Salvaged Clone Trooper Helmet';
    const item = bucket(character, [character, 'Star Wars']);
    item.releases[0].notes = 'May the 4th release. Star Wars helmets / May 4th.';
    expect(catalogCharacterGroups([item])[0].character).toBe(character);
    expect(catalogCharacterGroups([item], 'Star Wars')[0].character).toBe('Star Wars');
    for (const search of ['star wars', 'helmets', 'may 4th']) {
      expect(matchesCatalog(item, search, blank)).toBe(true);
      expect(matchesCatalog(item, search, { ...blank, character })).toBe(true);
      expect(matchesCatalog(item, search, { ...blank, character: 'Star Wars' })).toBe(true);
    }
  });

  it('buttons select the matching family, update counts/results and return to all buckets', () => {
    function Harness() {
      const [filters, setFilters] = useState(blank);
      return <>
        <CatalogQuickBrowse buckets={items} search="" filters={filters} onChange={character => setFilters({ ...filters, character })} />
        <output>{items.filter(item => matchesCatalog(item, '', filters)).map(item => item.name).join(' | ')}</output>
      </>;
    }
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'Star Wars 3' }));
    expect(screen.getByRole('button', { name: 'Star Wars 3' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('status').textContent).toContain('BDX Droid');
    expect(screen.getByRole('status').textContent).not.toContain('Mickey');
    fireEvent.click(screen.getByRole('button', { name: 'Mickey Mouse 2' }));
    expect(screen.getByRole('status').textContent).toContain('Hatbox Ghost Mickey');
    expect(screen.getByRole('status').textContent).not.toContain('BDX Droid');
    fireEvent.click(screen.getByRole('button', { name: 'All buckets 6' }));
    expect(screen.getByRole('status').textContent).toContain('Figment');
    cleanup();
  });
});
