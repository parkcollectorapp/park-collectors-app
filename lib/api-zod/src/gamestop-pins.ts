import type { ReferenceCatalogItem } from './reference-catalog';

// Owner-supplied GameStop packaging and photos; no release date was supplied.
const designs = [
  ['duchess-thomas-omalley', "Duchess & Thomas O'Malley"],
  ['marie', 'Marie'],
  ['berlioz', 'Berlioz'],
  ['toulouse', 'Toulouse'],
  ['scat-cat', 'Scat Cat'],
  ['cool-cat', 'Cool Cat'],
] as const;

export const gamestopPins: ReferenceCatalogItem[] = designs.map(([slug, character]) => ({
  id: `gamestop-aristocats-musical-notes-${slug}`,
  category: 'pins',
  name: `The Aristocats Musical Notes — ${character} Enamel Pin`,
  year: null,
  resorts: [],
  location: 'GameStop',
  releaseDate: null,
  reportedOn: '2026-11-07',
  listingEvidence: true,
  price: '$10.99',
  notes: 'Owner-reported GameStop release, priced at $10.99 each. The supplied package shows six collectible designs and states that it contains one enamel pin. This entry represents one design, not the full six-pin assortment. Exact release date and year were not supplied. Disney Parks availability is not confirmed.',
  imageUrl: `/api/storage/public-objects/reference-photos/gamestop-aristocats/${slug === 'marie' || slug === 'berlioz' || slug === 'toulouse' ? `${slug}-owner-original` : slug === 'duchess-thomas-omalley' ? `${slug}-corrected` : slug}.jpg`,
  imageCredit: slug === 'marie' || slug === 'berlioz' || slug === 'toulouse' ? 'Owner-supplied pin photo' : 'Owner-supplied package artwork (cropped)',
  setImage: {
    url: '/api/storage/public-objects/reference-photos/gamestop-aristocats/package.jpg',
    caption: 'The Aristocats Musical Notes — all six designs. Package contains one enamel pin, not the full set.',
    credit: 'Owner-supplied package photo',
  },
  sourceUrl: '/api/storage/public-objects/reference-photos/gamestop-aristocats/package.jpg',
  sourceTitle: 'Owner-supplied Aristocats enamel pin packaging; GameStop retailer and price reported by owner',
}));
