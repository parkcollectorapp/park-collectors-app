import records from './reference-data/referenceCatalog2026.json';
import sippers from './reference-data/sippers2026.json';
import shoppingTheParks from './reference-data/shoppingTheParks.json';
import { novemberPinReleases } from './november-pin-releases';
import { gamestopPins } from './gamestop-pins';

export type ReferenceCategory = 'sippers' | 'pins' | 'loungefly' | 'ears' | 'medallions';
export interface ReferenceCatalogItem {
  id: string;
  category: ReferenceCategory;
  name: string;
  year: number | null;
  resorts: string[];
  location: string;
  releaseDate: string | null;
  releaseStatus?: 'announced';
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
export const referenceCatalogItems = [...gamestopPins, ...novemberPinReleases, ...records, ...sippers, ...shoppingTheParks] as ReferenceCatalogItem[];
export const referenceCatalogAsOf = '2026-11-07';
export const referenceItemsFor = (category: string) => referenceCatalogItems.filter(item => item.category === category);
export const referenceItemById = new Map(referenceCatalogItems.map(item => [item.id, item]));
