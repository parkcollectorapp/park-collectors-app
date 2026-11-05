import { describe, expect, it } from 'vitest';
import { referenceCatalogItems, referenceItemById } from '@/lib/referenceCatalog';
import { referenceSaleInput } from '@/lib/catalogSale';

const imported = referenceCatalogItems.filter(item => item.id.startsWith('stp-'));
const normalize = (value: string) => value.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();

describe('Shopping the Parks reference import', () => {
  it('has stable unique IDs and no repeated source product, title, or image within a category', () => {
    expect(imported.length).toBeGreaterThan(1000);
    expect(new Set(referenceCatalogItems.map(item => item.id)).size).toBe(referenceCatalogItems.length);
    for (const key of [
      (item: typeof imported[number]) => item.sourceUrl,
      (item: typeof imported[number]) => `${item.category}:${normalize(item.name)}`,
      (item: typeof imported[number]) => `${item.category}:${new URL(item.imageUrl).pathname}`,
    ]) expect(new Set(imported.map(key)).size).toBe(imported.length);
  });

  it('preserves unknown original release data and credits linked source photos', () => {
    for (const item of imported) {
      expect(item.year).toBeNull();
      expect(item.releaseDate).toBeNull();
      expect(item.price).toBeNull();
      expect(item.releaseStatus).toBeUndefined();
      expect(item.listingEvidence).toBe(true);
      expect(item.sourceUrl).toMatch(/^https:\/\/shoppingtheparks\.com\/products\//);
      expect(item.imageUrl).toMatch(/^https:\/\/cdn\.shopify\.com\//);
      expect(new URL(item.imageUrl).searchParams.get('format')).toBe('jpg');
      expect(item.imageCredit).toBe('Shopping the Parks');
      expect(referenceItemById.get(item.id)).toBe(item);
    }
  });

  it.each(['pins', 'medallions', 'loungefly', 'ears'])('adds %s with existing detail, collection, wishlist and sale identity', category => {
    const items = imported.filter(item => item.category === category);
    expect(items.length).toBeGreaterThan(0);
    for (const item of items) {
      expect(referenceSaleInput(item.id)?.itemTitle).toBe(item.name);
    }
  });

  it('does not introduce obvious duplicates of the owner release-sheet announcements', () => {
    for (const name of ['Life Day 2026', 'Merry Menagerie', 'Aloha Kalikimaka 2026']) {
      expect(imported.some(item => item.name.includes(name))).toBe(false);
    }
  });
});
