import { describe, expect, it } from 'vitest';
import { isReferenceNewRelease } from '@workspace/api-zod/reference-catalog';
import { referenceCatalogAsOf, referenceCatalogItems, referenceItemsFor, referenceItemById, usThemeParkLocations } from './referenceCatalog';
import { upcomingReferenceReleases } from './newReleaseReferences';

describe('researched reference catalog data', () => {
  it('removes the owner-excluded Christmas party bag from catalog and new releases, not the ears', () => {
    const removedId = '2026-loungefly-mickeys-very-merry-christmas-party';
    expect(referenceCatalogItems.some(item => item.id === removedId)).toBe(false);
    expect(referenceItemsFor('loungefly').some(item => item.id === removedId)).toBe(false);
    expect(referenceItemById.has(removedId)).toBe(false);
    expect(upcomingReferenceReleases().some(item => item.id === removedId)).toBe(false);
    expect(referenceItemById.has('2026-ears-mickeys-very-merry-christmas-party')).toBe(true);
  });
  it('provides sourced records and uses a photo only when a source supplies one', () => {
    for (const category of ['sippers', 'pins', 'loungefly', 'ears', 'medallions', 'ice-cream-buckets']) {
      expect(referenceItemsFor(category).length).toBeGreaterThan(0);
    }
    expect(new Set(referenceCatalogItems.map(item => item.id)).size).toBe(referenceCatalogItems.length);
    for (const item of referenceCatalogItems) {
      expect(item.year === null || item.year <= 2026).toBe(true);
      expect(item.name.trim()).not.toBe('');
      if (item.imageUrl) expect(item.imageUrl).toMatch(/^(https:\/\/|\/api\/storage\/public-objects\/)/);
      if (item.sourceUrl) expect(item.sourceUrl).toMatch(/^(https:\/\/|\/api\/storage\/public-objects\/)/);
      else expect(item.id).toBe('sipper-2026-santa-mickey');
      if (item.imageUrl) expect(item.imageCredit.trim()).not.toBe('');
      expect(item.sourceTitle.trim()).not.toBe('');
       if (!item.listingEvidence && item.id !== 'sipper-2026-santa-mickey' && item.id !== '2026-electrical-water-pageant-mystery-pin-set' && !item.location.includes('D23 Expo 2026')) expect(item.resorts.length).toBeGreaterThan(0);
      expect(item.reportedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(item.reportedOn <= referenceCatalogAsOf).toBe(true);
      if (item.releaseDate) {
        expect(item.releaseDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        if (item.releaseStatus === 'announced') expect(item.releaseDate).toMatch(/^2026-11-/);
        else expect(item.releaseDate <= referenceCatalogAsOf).toBe(true);
      }
    }
  });
  it('includes all 240 Disney Medallion Collectors entries with their own source links', () => {
    const sourceRecords = referenceCatalogItems.flatMap(item => [
      ...(item.sourceUrl.startsWith('https://www.disneymedallioncollectors.com/coins/') ? [item.sourceUrl] : []),
      ...(item.additionalSources ?? [])
        .filter(source => source.url.startsWith('https://www.disneymedallioncollectors.com/coins/'))
        .map(source => source.url),
    ]);
    expect(sourceRecords).toHaveLength(240);
    expect(new Set(sourceRecords).size).toBe(240);
    expect(referenceItemsFor('medallions').filter(item => item.id.startsWith('dmc-medallion-'))).toHaveLength(188);
    expect(referenceItemById.get('dmc-medallion-331')).toMatchObject({
      category: 'medallions',
      year: 2026,
      resorts: [],
      location: expect.stringContaining('D23 Expo 2026'),
      availability: 'Event exclusive',
    });
    expect(referenceItemById.get('2026-medallions-096')?.additionalSources?.some(source =>
      source.url.includes('/coins/327/'),
    )).toBe(true);
  });

  it('includes researched U.S. Universal, Dollywood, and SeaWorld park entries', () => {
    expect(usThemeParkLocations).toContain('Universal Kids Resort');
    expect(usThemeParkLocations).toContain('Dollywood Theme Park');
    expect(usThemeParkLocations).toContain('SeaWorld San Diego');
    expect(usThemeParkLocations).toContain('SeaWorld San Antonio');
    for (const category of ['sippers', 'pins', 'loungefly', 'ears', 'medallions']) {
      expect(referenceItemsFor(category).some(item => item.id.startsWith('us-')), category).toBe(true);
    }
    const universalEars = referenceItemById.get('us-universal-orlando-shrek-ears-headband');
    expect(universalEars?.resorts).toContain('Universal Studios Florida');
    expect(universalEars?.price).toBe('$23');
    expect(referenceItemById.get('us-dollywood-40th-anniversary-ears-2025')?.imageUrl).toBe('');
  });

  it('includes all 54 owner-supplied November announcements, with shared resort products combined', () => {
    const announcements = referenceItemsFor('pins').filter(item => item.releaseStatus === 'announced');
    expect(announcements).toHaveLength(54);
    // The wider pin catalog grows independently of these 54 announcements.
    expect(referenceItemsFor('pins').length).toBeGreaterThanOrEqual(announcements.length);
    expect(announcements.find(item => item.id === 'pin-2026-nov-life-day')?.resorts).toHaveLength(2);
    expect(announcements.find(item => item.id === 'pin-2026-nov-holiday-six-pin-box')?.price).toBe('$140');
    expect(announcements.every(item => item.imageCredit.includes('owner-supplied'))).toBe(true);
    expect(announcements.filter(item => item.name.includes('Ornament & Pin'))).toHaveLength(2);
  });

  it('adds the owner-supplied Figment mystery pin set to November New Releases', () => {
    const item = referenceItemById.get('2026-epcot-world-showcase-figment-mystery-pin-set');
    expect(item).toMatchObject({
      category: 'pins',
      name: 'EPCOT World Showcase Figment Mystery Pin Set',
      year: 2026,
      resorts: ['Walt Disney World'],
      location: 'EPCOT — World Showcase',
      releaseDate: null,
      reportedOn: '2026-11-27',
      price: '$24.99',
      imageUrl: '/api/storage/public-objects/reference-photos/figment-world-showcase-mystery-pin-set.jpg',
      imageCredit: 'Owner-supplied photo',
    });
    expect(item?.notes).toContain('one of six revealed pavilion pins and one of six concealed mystery pins');
    expect(isReferenceNewRelease(item!, '2026-11-01')).toBe(true);
  });

  it('lists each revealed Figment pavilion pin individually alongside the set', () => {
    const pavilionNames = ['China', 'France', 'Germany', 'Italy', 'Mexico', 'Morocco'];
    const individualPins = referenceItemsFor('pins').filter(item =>
      item.id.startsWith('2026-epcot-figment-revealed-'),
    );

    expect(individualPins).toHaveLength(6);
    expect(individualPins.map(item => item.name)).toEqual(
      pavilionNames.map(name => `EPCOT World Showcase Figment — ${name} Pavilion Pin`),
    );
    expect(individualPins.every(item =>
      item.imageUrl.startsWith('/api/storage/public-objects/reference-pins/epcot-figment-world-showcase-2026/') &&
      item.setImage?.url === '/api/storage/public-objects/reference-photos/figment-world-showcase-mystery-pin-set.jpg' &&
      item.price === null &&
      upcomingReferenceReleases(new Date('2026-11-28T17:00:00-05:00')).some(release => release.id === item.id),
    )).toBe(true);
    expect(upcomingReferenceReleases(new Date('2026-11-28T17:00:00-05:00')).some(item =>
      item.id === '2026-epcot-world-showcase-figment-mystery-pin-set',
    )).toBe(true);
  });

  it('adds the Electrical Water Pageant set as a clearly labeled online New Release', () => {
    const item = referenceItemById.get('2026-electrical-water-pageant-mystery-pin-set');
    expect(item).toMatchObject({
      category: 'pins',
      name: 'Electrical Water Pageant Mystery Pin Set',
      year: 2026,
      resorts: [],
      location: 'Online — Carousel of Products (WDW News Today)',
      releaseDate: null,
      releaseStatus: 'available',
      reportedOn: '2026-12-08',
      price: '$22.99',
      imageCredit: 'Carousel of Products / WDW News Today product photo',
    });
    expect(item?.notes).toContain('9 pin designs plus 1 mystery chaser');
    expect(item?.notes).toContain('2 randomly selected hard-enamel pins');
    expect(upcomingReferenceReleases(new Date('2026-12-08T17:00:00-05:00')).some(release => release.id === item?.id)).toBe(true);
    expect(upcomingReferenceReleases(new Date('2027-01-01T05:00:00-05:00')).some(release => release.id === item?.id)).toBe(false);
  });

  it('adds Mickey’s Ice Cream Truck to the Ice Cream Buckets catalog and December New Releases', () => {
    const item = referenceItemById.get('ice-cream-bucket-mickeys-ice-cream-truck');
    expect(item).toMatchObject({
      category: 'ice-cream-buckets',
      name: 'Mickey’s Ice Cream Truck',
      year: 2024,
      resorts: ['Disneyland Resort', 'Walt Disney World'],
      location: 'Hollywood Scoops — Disney’s Hollywood Studios',
      releaseDate: null,
      releaseStatus: 'available',
      reportedOn: '2026-12-08',
      price: '$18.99 with sundae',
      imageCredit: 'Disney for Foodies Facebook post',
    });
    expect(item?.notes).toContain('debuted at Disneyland in 2024');
    expect(item?.notes).toContain('does not give an exact Disney World start date');
    expect(upcomingReferenceReleases(new Date('2026-12-08T17:00:00-05:00')).some(release => release.id === item?.id)).toBe(true);
    expect(upcomingReferenceReleases(new Date('2027-01-01T05:00:00-05:00')).some(release => release.id === item?.id)).toBe(false);
  });

  it('includes verified sippers without duplicating cross-resort reports', () => {
    const sippers = referenceItemsFor('sippers');
    expect(sippers).toHaveLength(18);
    expect(sippers.find(item => item.id === 'sipper-2026-bantha')?.resorts).toHaveLength(2);
    expect(sippers.find(item => item.id === 'sipper-2026-bluey')?.additionalSources).toHaveLength(1);
    expect(sippers.find(item => item.id === 'sipper-2026-haunted-cozy-cone')?.notes).toContain('Returning 2025 design');
  });

  it('lists the owner-supplied Stitch Christmas Tree announcement once in Sippers', () => {
    const matches = referenceItemsFor('sippers').filter(item => item.id === 'sipper-2026-stitch-christmas-tree');
    expect(matches).toHaveLength(1);
    expect(matches[0]).toMatchObject({
      name: 'Stitch Christmas Tree Sipper',
      releaseDate: '2026-11-06',
      releaseStatus: 'announced',
      reportedOn: '2026-11-04',
      resorts: ['Walt Disney World'],
      price: null,
      imageCredit: 'Disney, via WDWMAGIC',
    });
    expect(matches[0].location).toContain('Magic Kingdom');
    expect(matches[0].location).toContain('EPCOT');
    expect(matches[0].location).toContain('Hollywood Studios');
    expect(matches[0].location).toContain('Animal Kingdom');
  });

  it('never treats a marketplace listing as a reference record', () => {
    expect(referenceItemsFor('buckets')).toEqual([]);
    expect(referenceItemsFor('marketplace')).toEqual([]);
  });
});
