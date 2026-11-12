import records from './reference-data/referenceCatalog2026.json';
import sippers from './reference-data/sippers2026.json';
import shoppingTheParks from './reference-data/shoppingTheParks.json';
import { novemberPinReleases } from './november-pin-releases';
import { gamestopPins } from './gamestop-pins';
import { gamestopVillainsPins } from './gamestop-villains-pins';
import { loungeflyParkReleases2026 } from './loungefly-park-releases-2026';
import { earsParkReleases2026 } from './ears-park-releases-2026';
import { christmasPartyReleases2026 } from './christmas-party-releases-2026';
import { disneylandMedallionReleases2026 } from './disneyland-medallion-releases-2026';
import { novemberLoungeflyRetailReleases2026 } from './november-loungefly-retail-releases-2026';

export type ReferenceCategory = 'sippers' | 'pins' | 'loungefly' | 'ears' | 'medallions';
export interface ReferenceCatalogItem {
  id: string;
  category: ReferenceCategory;
  name: string;
  year: number | null;
  resorts: string[];
  location: string;
  releaseDate: string | null;
  releaseStatus?: 'announced' | 'available';
  reportedOn: string;
  listingEvidence?: boolean;
  price: string | null;
  notes: string;
  imageUrl: string;
  imageCredit: string;
  setImage?: { url: string; caption: string; credit: string };
  sourceUrl: string;
  sourceTitle: string;
  additionalSources?: { title: string; url: string; reportedOn: string }[];
}

/** Legacy park-availability reports omit status; they are not TBA announcements. */
export function isReferenceNewRelease(item: ReferenceCatalogItem, monthStart: string) {
  return item.releaseStatus === 'announced'
    ? !item.releaseDate || item.releaseDate >= monthStart
    : (item.releaseDate ?? item.reportedOn) >= monthStart;
}
// Park availability is required, not merely a Disney license or reseller listing.
// Keep source records intact so historical member/order identifiers are not erased.
const excludedRetailer = /box[\s-]*lunch|hot[\s-]*topic|gamestop/i;
// Owner removed this bag only; retain its source record for historical identifiers.
const ownerRemovedItems = new Set(['2026-loungefly-mickeys-very-merry-christmas-party']);
export const isDisneyParkItem = (item: ReferenceCatalogItem) =>
  !excludedRetailer.test([item.name, item.location, item.sourceUrl, item.sourceTitle, item.notes].join(' ')) &&
  (item.resorts.length > 0 || item.id === 'sipper-2026-santa-mickey');
export const referenceCatalogItems = ([...novemberLoungeflyRetailReleases2026, ...disneylandMedallionReleases2026, ...christmasPartyReleases2026, ...gamestopVillainsPins, ...gamestopPins, ...earsParkReleases2026, ...loungeflyParkReleases2026, ...novemberPinReleases, ...records, ...sippers, ...shoppingTheParks] as ReferenceCatalogItem[]).filter(item => isDisneyParkItem(item) && !ownerRemovedItems.has(item.id));
export const referenceCatalogAsOf = '2026-11-11';
export const referenceItemsFor = (category: string) => referenceCatalogItems.filter(item => item.category === category);
export const referenceItemById = new Map(referenceCatalogItems.map(item => [item.id, item]));
