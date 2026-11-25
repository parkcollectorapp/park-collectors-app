import { describe, expect, it } from 'vitest';
import type { Bucket } from '@workspace/api-client-react';
import type { ReferenceCatalogItem } from './referenceCatalog';
import { matchesParkBrand, matchesReferenceParkBrand } from './parkBrandFilter';
import { matchesCatalog } from './catalogFilters';

const bucket = (destination: string, park: string): Bucket => ({
  id: 'bucket-1',
  name: 'Park collectible',
  characters: [],
  releases: [{ id: 'release-1', name: 'Park collectible', year: 2026, destination, park, characters: [], seasons: [], festivals: [], notes: '' }],
} as unknown as Bucket);

const reference = (resorts: string[], location = ''): ReferenceCatalogItem => ({
  id: 'reference-1',
  category: 'pins',
  name: 'Park collectible',
  resorts,
  location,
} as unknown as ReferenceCatalogItem);
const filters = { year: '', destination: '', park: '', character: '', season: '', festival: '' };

describe('park brand catalog filters', () => {
  it('matches Disney resorts and their park names', () => {
    expect(matchesCatalog(bucket('Walt Disney World', 'Magic Kingdom'), '', filters, 'disney')).toBe(true);
    expect(matchesReferenceParkBrand(reference(['Disneyland Resort']), 'disney')).toBe(true);
  });

  it('matches Universal, Sea World spelling variants, and Dollywood', () => {
    expect(matchesCatalog(bucket('Universal Studios Hollywood', 'Universal Studios Hollywood'), '', filters, 'universal')).toBe(true);
    expect(matchesReferenceParkBrand(reference(['SeaWorld Orlando']), 'seaworld')).toBe(true);
    expect(matchesReferenceParkBrand(reference([], 'Sea World San Antonio'), 'seaworld')).toBe(true);
    expect(matchesReferenceParkBrand(reference(['Dollywood Parks & Resorts']), 'dollywood')).toBe(true);
  });

  it('combines the park brand with existing bucket release filters', () => {
    const multirelease = {
      ...bucket('Walt Disney World', 'Magic Kingdom'),
      releases: [
        ...bucket('Walt Disney World', 'Magic Kingdom').releases,
        { id: 'release-2', name: 'Park collectible', year: 2026, destination: 'Universal Studios Florida', park: 'Universal Studios Florida', characters: [], seasons: [], festivals: [], notes: '' },
      ],
    } as Bucket;
    expect(matchesCatalog(multirelease, '', { ...filters, destination: 'Walt Disney World' }, 'universal')).toBe(false);
    expect(matchesCatalog(multirelease, '', { ...filters, destination: 'Universal Studios Florida' }, 'universal')).toBe(true);
  });

  it('does not classify a park by the collectible name alone', () => {
    expect(matchesCatalog({ ...bucket('Universal Studios Florida', 'Universal Studios Florida'), name: 'Disney Character' }, '', filters, 'disney')).toBe(false);
    expect(matchesParkBrand(['Dollywood'], 'universal')).toBe(false);
  });
});
