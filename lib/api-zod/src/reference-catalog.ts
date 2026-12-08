import records from './reference-data/referenceCatalog2026.json';
import sippers from './reference-data/sippers2026.json';
import shoppingTheParks from './reference-data/shoppingTheParks.json';
import { ownerSupplied2026Pins } from './owner-supplied-2026-pins';
import { novemberPinReleases } from './november-pin-releases';
import { gamestopPins } from './gamestop-pins';
import { gamestopVillainsPins } from './gamestop-villains-pins';
import { loungeflyParkReleases2026 } from './loungefly-park-releases-2026';
import { earsParkReleases2026 } from './ears-park-releases-2026';
import { christmasPartyReleases2026 } from './christmas-party-releases-2026';
import { disneylandMedallionReleases2026 } from './disneyland-medallion-releases-2026';
import { novemberLoungeflyRetailReleases2026 } from './november-loungefly-retail-releases-2026';
import { usParkReferenceReleases } from './us-park-reference-releases';
import { ownerSuppliedIceCreamBuckets } from './owner-supplied-ice-cream-buckets';

export type ReferenceCategory = 'sippers' | 'pins' | 'loungefly' | 'ears' | 'medallions' | 'ice-cream-buckets';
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

export const usThemeParkLocations = [
  'Universal Studios Florida',
  'Universal Islands of Adventure',
  'Universal Volcano Bay',
  'Universal Epic Universe',
  'Universal Kids Resort',
  'Universal Studios Hollywood',
  'Dollywood Theme Park',
  'SeaWorld Orlando',
  'SeaWorld San Diego',
  'SeaWorld San Antonio',
] as const;

/** Legacy park-availability reports omit status; they are not TBA announcements. */
export function isReferenceNewRelease(item: ReferenceCatalogItem, monthStart: string) {
  return item.releaseStatus === 'announced'
    ? !item.releaseDate || item.releaseDate >= monthStart
    : (item.releaseDate ?? item.reportedOn) >= monthStart;
}
// Named in-park availability is required, not merely a park license or reseller listing.
// Keep source records intact so historical member/order identifiers are not erased.
const excludedRetailer = /box[\s-]*lunch|hot[\s-]*topic|gamestop/i;
// Owner removed this bag only; retain its source record for historical identifiers.
const ownerRemovedItems = new Set(['2026-loungefly-mickeys-very-merry-christmas-party']);
// Explicit owner-requested online mystery set; keep it labeled as online-only.
const ownerRequestedOnlineReleaseItems = new Set(['2026-electrical-water-pageant-mystery-pin-set']);
export const isParkCatalogItem = (item: ReferenceCatalogItem) =>
  !excludedRetailer.test([item.name, item.location, item.sourceUrl, item.sourceTitle, item.notes].join(' ')) &&
  (item.resorts.length > 0 || item.id === 'sipper-2026-santa-mickey' || ownerRequestedOnlineReleaseItems.has(item.id));
export const referenceCatalogItems = ([...usParkReferenceReleases, ...novemberLoungeflyRetailReleases2026, ...disneylandMedallionReleases2026, ...christmasPartyReleases2026, ...gamestopVillainsPins, ...gamestopPins, ...earsParkReleases2026, ...loungeflyParkReleases2026, ...novemberPinReleases, ...ownerSupplied2026Pins, ...ownerSuppliedIceCreamBuckets, ...records, ...sippers, ...shoppingTheParks] as ReferenceCatalogItem[]).filter(item => isParkCatalogItem(item) && !ownerRemovedItems.has(item.id));
export const referenceCatalogAsOf = '2026-12-08';
export const referenceItemsFor = (category: string) => referenceCatalogItems.filter(item => item.category === category);
export const referenceItemById = new Map(referenceCatalogItems.map(item => [item.id, item]));
