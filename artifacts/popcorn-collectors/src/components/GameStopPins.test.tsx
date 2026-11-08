import { describe, expect, it } from 'vitest';
import { referenceCatalogItems, referenceItemById } from '@/lib/referenceCatalog';

describe('owner-supplied GameStop Aristocats pins', () => {
  it('adds six distinct priced designs with working detail identifiers and photo paths', () => {
    const pins = referenceCatalogItems.filter(item => item.id.startsWith('gamestop-aristocats-'));
    expect(pins).toHaveLength(6);
    expect(new Set(referenceCatalogItems.map(item => item.id)).size).toBe(referenceCatalogItems.length);
    expect(new Set(pins.map(item => item.imageUrl)).size).toBe(6);
    expect(referenceItemById.get('gamestop-aristocats-musical-notes-duchess-thomas-omalley')?.imageUrl)
      .toBe('/api/storage/public-objects/reference-photos/gamestop-aristocats/duchess-thomas-omalley-corrected.jpg');
    expect(referenceItemById.get('gamestop-aristocats-musical-notes-marie')?.imageUrl)
      .toBe('/api/storage/public-objects/reference-photos/gamestop-aristocats/marie-owner-original.jpg');
    expect(referenceItemById.get('gamestop-aristocats-musical-notes-berlioz')?.imageUrl)
      .toBe('/api/storage/public-objects/reference-photos/gamestop-aristocats/berlioz-owner-original.jpg');
    expect(referenceItemById.get('gamestop-aristocats-musical-notes-toulouse')?.imageUrl)
      .toBe('/api/storage/public-objects/reference-photos/gamestop-aristocats/toulouse-owner-original.jpg');
    expect(referenceItemById.get('gamestop-aristocats-musical-notes-toulouse')?.imageCredit)
      .toBe('Owner-supplied pin photo');
    for (const pin of pins) {
      expect(referenceItemById.get(pin.id)).toBe(pin);
      expect(pin.category).toBe('pins');
      expect(pin.price).toBe('$10.99');
      expect(pin.location).toBe('GameStop');
      expect(pin.releaseDate).toBeNull();
      expect(pin.year).toBeNull();
      expect(pin.resorts).toEqual([]);
      expect(pin.imageUrl).toContain('/reference-photos/gamestop-aristocats/');
      expect(pin.setImage?.url).toBe('/api/storage/public-objects/reference-photos/gamestop-aristocats/package.jpg');
      expect(pin.setImage?.url).not.toBe(pin.imageUrl);
      expect(pin.notes).toContain('one design, not the full six-pin assortment');
    }
  });
});
