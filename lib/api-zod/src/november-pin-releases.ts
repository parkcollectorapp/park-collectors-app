import rows from './reference-data/november-pins-2026.json';
import type { ReferenceCatalogItem } from './reference-catalog';

const prefix = '/api/storage/public-objects/reference-pins/november-2026';
export const novemberPinReleases: ReferenceCatalogItem[] = rows.map(row => {
  const [slug, name, day, price, resort, sheet, , , , , notes] = row;
  const both = resort === 'Both';
  return {
    id: `pin-2026-nov-${slug}`,
    category: 'pins',
    name: String(name),
    year: 2026,
    resorts: both ? ['Walt Disney World', 'Disneyland Resort'] : [resort === 'WDW' ? 'Walt Disney World' : 'Disneyland Resort'],
    location: both ? 'Walt Disney World / Disneyland Resort — see release notes for restrictions' : resort === 'WDW' ? 'Walt Disney World — see release notes for location restrictions' : 'Disneyland Resort — see release notes for location restrictions',
    releaseDate: `2026-11-${String(day).padStart(2, '0')}`,
    releaseStatus: 'announced',
    reportedOn: '2026-11-01',
    price: String(price),
    notes: `${notes} Expected release per Disney Pins November 2026 release sheet; dates, availability, and edition sizes are subject to change.${both ? ' Same pin announced for both resorts; one catalog entry.' : ''}${(both || resort === 'DL') && day === 3 ? ' Disneyland starred releases use the virtual queue where indicated on the source sheet.' : ''}`,
    imageUrl: `${prefix}/${slug}.jpg`,
    imageCredit: 'Disney Pins / Disney — owner-supplied November 2026 release sheet (cropped)',
    sourceUrl: `${prefix}/source-${sheet}.jpg`,
    sourceTitle: `Disney Pins November 2026 ${Number(sheet) <= 2 ? 'Walt Disney World' : 'Disneyland Resort'} release sheet`,
    ...(both ? { additionalSources: [{
      title: 'Disneyland Resort November 2026 release sheet',
      url: `${prefix}/source-${Number(sheet) === 1 ? 3 : 4}.jpg`,
      reportedOn: '2026-11-01',
    }] } : {}),
  };
});
