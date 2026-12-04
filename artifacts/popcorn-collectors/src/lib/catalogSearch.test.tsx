import { describe, expect, it } from 'vitest';
import type { Bucket } from '@workspace/api-client-react';
import type { ReferenceCatalogItem } from './referenceCatalog';
import { buildCatalogSearchItems, searchCatalogItems } from './catalogSearch';

const bucket = {
  id: 'mickey-train',
  name: '2026 Mickey Train Light-Up Bucket',
  year: 2026,
  releaseDate: '2026-01-01',
  destination: 'Walt Disney World',
  park: 'Magic Kingdom',
  notes: 'Interactive whistle',
  characters: ['Mickey Mouse'],
  seasons: ['Holiday'],
  festivals: [],
  imageUrl: 'https://images.test/mickey-train.jpg',
  isNew: true,
  datePrecision: 'day',
  verification: null,
  owned: false,
  releases: [{
    id: 'mickey-train-release',
    name: 'Mickey Train Light-Up Bucket',
    year: 2026,
    releaseDate: '2026-01-01',
    destination: 'Walt Disney World',
    park: 'Magic Kingdom',
    datePrecision: 'day',
    notes: 'Interactive whistle',
    verification: null,
    characters: ['Mickey Mouse'],
    seasons: ['Holiday'],
    festivals: [],
    owned: false,
    imageUrl: 'https://images.test/mickey-train.jpg',
  }],
} as unknown as Bucket;

const pin: ReferenceCatalogItem = {
  id: 'figment-2026-pin',
  category: 'pins',
  name: 'Figment Holiday Sweater Pin',
  year: 2026,
  resorts: ['EPCOT'],
  location: 'World Showcase',
  releaseDate: '2026-11-01',
  releaseStatus: 'available',
  reportedOn: '2026-11-01',
  price: '$19.99',
  notes: 'Figment in a holiday sweater',
  imageUrl: 'https://images.test/figment-pin.jpg',
  imageCredit: 'Test photographer',
  sourceUrl: 'https://source.test/figment-pin',
  sourceTitle: 'Release announcement',
};

const minnieEars: ReferenceCatalogItem = {
  ...pin,
  id: 'minnie-ears',
  category: 'ears',
  name: 'Minnie Balloon Ear Headband',
  year: 2024,
  resorts: ['Disneyland Resort'],
  location: 'Disneyland Park',
};

const items = buildCatalogSearchItems([bucket], [pin, minnieEars]);

describe('cross-catalog search', () => {
  it('indexes bucket and reference catalogs with category-specific detail links and photos', () => {
    expect(items.map(item => item.key)).toEqual(['buckets:mickey-train', 'pins:figment-2026-pin', 'ears:minnie-ears']);
    expect(items[0]).toMatchObject({
      categoryLabel: 'Buckets',
      href: '/bucket/mickey-train',
      imageUrl: 'https://images.test/mickey-train.jpg',
      parks: ['Magic Kingdom', 'Walt Disney World'],
      years: [2026],
    });
    expect(items[1]).toMatchObject({
      categoryLabel: 'Pins',
      href: '/catalog/pins/figment-2026-pin',
      parks: ['EPCOT', 'World Showcase'],
    });
  });

  it('searches names, characters, park names, years, and curated aliases', () => {
    expect(searchCatalogItems(items, { query: 'Mickey', category: 'all', park: '', year: '' }).map(item => item.id))
      .toEqual(['mickey-train']);
    expect(searchCatalogItems(items, { query: 'EPCOT', category: 'all', park: '', year: '' }).map(item => item.id))
      .toEqual(['figment-2026-pin']);
    expect(searchCatalogItems(items, { query: 'Minnie Mouse', category: 'all', park: '', year: '' }).map(item => item.id))
      .toEqual(['minnie-ears']);
    expect(searchCatalogItems(items, { query: '2026', category: 'all', park: '', year: '' }).map(item => item.id))
      .toContain('figment-2026-pin');
  });

  it('tolerates accents, punctuation, and a single transposed letter pair', () => {
    const accented = { ...pin, id: 'jose-pin', name: 'José Holiday Pin' };
    const records = buildCatalogSearchItems([], [accented]);
    expect(searchCatalogItems(records, { query: 'jose holiday', category: 'all', park: '', year: '' }).map(item => item.id))
      .toEqual(['jose-pin']);
    expect(searchCatalogItems(items, { query: 'Mickey Trian', category: 'all', park: '', year: '' }).map(item => item.id))
      .toEqual(['mickey-train']);
  });

  it('applies exact category, park, and year filters without merging catalog records', () => {
    const filtered = searchCatalogItems(items, { query: '2026', category: 'pins', park: 'EPCOT', year: '2026' });
    expect(filtered.map(item => item.id)).toEqual(['figment-2026-pin']);
    expect(searchCatalogItems(items, { query: '', category: 'buckets', park: 'Disneyland Resort', year: '' }).map(item => item.id))
      .toEqual([]);
    expect(items).toHaveLength(3);
  });
});
