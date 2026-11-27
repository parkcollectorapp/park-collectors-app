import { describe, expect, it } from 'vitest';
import type { Bucket } from '@workspace/api-client-react';
import type { ReferenceCatalogItem } from './referenceCatalog';
import { matchesBucketParkBrand, matchesParkBrand, matchesReferenceParkBrand } from './parkBrandFilter';

describe('marketplace park brand filters', () => {
  it('classifies named parks and other cataloged parks without treating missing locations as Other', () => {
    expect(matchesParkBrand(['Universal Studios Florida'], 'universal')).toBe(true);
    expect(matchesParkBrand(['Cedar Point'], 'other')).toBe(true);
    expect(matchesParkBrand(['Walt Disney World'], 'other')).toBe(false);
    expect(matchesParkBrand([''], 'other')).toBe(false);
  });

  it('filters catalog items and buckets by their park information', () => {
    const item = {
      id: 'sea-world-pin', category: 'pins', name: 'SeaWorld pin', year: 2026,
      resorts: ['SeaWorld San Diego'], location: 'SeaWorld San Diego', releaseDate: null,
      reportedOn: '2026-11-25', price: null, notes: '', imageUrl: '', imageCredit: '',
      sourceUrl: '', sourceTitle: '',
    } as ReferenceCatalogItem;
    const bucket = { destination: 'Universal Studios Florida', park: 'Universal Orlando' } as Bucket;
    const dollywoodBucket = { destination: 'Dollywood Parks & Resorts', park: 'Dollywood Theme Park' } as Bucket;
    const seaworldBucket = {
      destination: 'SeaWorld Parks & Entertainment',
      park: 'SeaWorld Orlando / SeaWorld San Antonio / SeaWorld San Diego',
    } as Bucket;
    expect(matchesReferenceParkBrand(item, 'seaworld')).toBe(true);
    expect(matchesReferenceParkBrand(item, 'other')).toBe(false);
    expect(matchesBucketParkBrand(bucket, 'universal')).toBe(true);
    expect(matchesBucketParkBrand(bucket, 'dollywood')).toBe(false);
    expect(matchesBucketParkBrand(dollywoodBucket, 'dollywood')).toBe(true);
    expect(matchesBucketParkBrand(seaworldBucket, 'seaworld')).toBe(true);
    expect(matchesBucketParkBrand(seaworldBucket, 'other')).toBe(false);
  });
});
