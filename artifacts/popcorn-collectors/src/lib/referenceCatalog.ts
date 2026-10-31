import records from '@/data/referenceCatalog2026.json';
import sippers from '@/data/sippers2026.json';

export type ReferenceCategory = 'sippers' | 'pins' | 'loungefly' | 'ears' | 'medallions';

export interface ReferenceCatalogItem {
  id: string;
  category: ReferenceCategory;
  name: string;
  year: number;
  resorts: string[];
  location: string;
  releaseDate: string | null;
  reportedOn: string;
  price: string | null;
  notes: string;
  imageUrl: string;
  imageCredit: string;
  sourceUrl: string;
  sourceTitle: string;
  additionalSources?: { title: string; url: string; reportedOn: string }[];
}

export const referenceCatalogItems = [...records, ...sippers] as ReferenceCatalogItem[];
export const referenceCatalogAsOf = '2026-10-31';
export const referenceItemsFor = (category: string) =>
  referenceCatalogItems.filter(item => item.category === category);
