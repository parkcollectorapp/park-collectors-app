import type { ReferenceCatalogItem } from './reference-catalog';

const designs = [
  ['yzma', 'Yzma'],
  ['maleficent', 'Maleficent'],
  ['evil-queen', 'Evil Queen'],
  ['ursula', 'Ursula'],
  ['hades', 'Hades'],
  ['dr-facilier', 'Dr. Facilier'],
] as const;
const photoPath = '/api/storage/public-objects/reference-photos/gamestop-villains-floral';

export const gamestopVillainsPins: ReferenceCatalogItem[] = designs.map(([slug, character]) => ({
  id: `gamestop-villains-floral-${slug}`,
  category: 'pins',
  name: `Disney Villains Floral Frame — ${character} Enamel Pin`,
  year: null,
  resorts: [],
  location: 'GameStop',
  releaseDate: null,
  reportedOn: '2026-11-08',
  listingEvidence: true,
  price: '$10.99',
  notes: 'Owner-reported GameStop assortment with six Disney Villains designs, priced at $10.99 each. Each package contains one enamel pin, not all six. This catalog entry represents one individual design. The exact release date and year were not supplied; Disney Parks availability is not confirmed.',
  imageUrl: `${photoPath}/${slug}.jpg`,
  imageCredit: 'Owner-supplied photograph, cropped to show this individual pin',
  setImage: {
    url: `${photoPath}/set.jpg`,
    caption: 'All six Disney Villains pins in the assortment. Sold individually at $10.99 each; each package contains one enamel pin.',
    credit: 'Owner-supplied photograph of the full six-pin assortment',
  },
  sourceUrl: `${photoPath}/package.jpg`,
  sourceTitle: 'Owner-supplied Disney Villains enamel pin packaging, photographs, GameStop retailer and price',
}));
