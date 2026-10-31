import { describe, expect, it } from 'vitest';
import { referenceCatalogAsOf, referenceCatalogItems, referenceItemsFor } from './referenceCatalog';

describe('researched reference catalog data', () => {
  it('provides sourced, pictured 2026 records in all five reference categories', () => {
    for (const category of ['sippers', 'pins', 'loungefly', 'ears', 'medallions']) {
      expect(referenceItemsFor(category).length).toBeGreaterThan(0);
    }
    expect(new Set(referenceCatalogItems.map(item => item.id)).size).toBe(referenceCatalogItems.length);
    for (const item of referenceCatalogItems) {
      expect(item.year).toBe(2026);
      expect(item.name.trim()).not.toBe('');
      expect(item.imageUrl).toMatch(/^https:\/\//);
      expect(item.sourceUrl).toMatch(/^https:\/\//);
      expect(item.imageCredit.trim()).not.toBe('');
      expect(item.sourceTitle.trim()).not.toBe('');
      expect(item.resorts.length).toBeGreaterThan(0);
      expect(item.reportedOn).toMatch(/^2026-\d{2}-\d{2}$/);
      expect(item.reportedOn <= referenceCatalogAsOf).toBe(true);
      if (item.releaseDate) {
        expect(item.releaseDate).toMatch(/^2026-\d{2}-\d{2}$/);
        expect(item.releaseDate <= referenceCatalogAsOf).toBe(true);
      }
    }
  });

  it('includes verified sippers without duplicating cross-resort reports', () => {
    const sippers = referenceItemsFor('sippers');
    expect(sippers).toHaveLength(13);
    expect(sippers.find(item => item.id === 'sipper-2026-bantha')?.resorts).toHaveLength(2);
    expect(sippers.find(item => item.id === 'sipper-2026-bluey')?.additionalSources).toHaveLength(1);
    expect(sippers.find(item => item.id === 'sipper-2026-haunted-cozy-cone')?.notes).toContain('Returning 2025 design');
  });

  it('never treats a marketplace listing as a reference record', () => {
    expect(referenceItemsFor('buckets')).toEqual([]);
    expect(referenceItemsFor('marketplace')).toEqual([]);
  });
});
