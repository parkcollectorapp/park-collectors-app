import type { ReferenceCatalogItem } from './reference-catalog';

const figmentMysteryPhoto =
  '/api/storage/public-objects/reference-photos/figment-world-showcase-mystery-pin-set.jpg';

const figmentSetSource =
  'https://wdwnt.com/2026/11/world-showcase-figment-reveal-conceal-mystery-pins-arrive-at-epcot/';
const figmentSetSourceTitle =
  'World Showcase Figment Reveal/Conceal Mystery Pins Arrive at EPCOT — WDW News Today';
const figmentSetImage = {
  url: figmentMysteryPhoto,
  caption: 'EPCOT World Showcase Figment mystery pin set',
  credit: 'Owner-supplied photo',
};

const figmentRevealedPins = [
  {
    pavilion: 'China',
    id: '2026-epcot-figment-revealed-china',
    image: 'figment-world-showcase-china-2026.jpg',
  },
  {
    pavilion: 'France',
    id: '2026-epcot-figment-revealed-france',
    image: 'figment-world-showcase-france-2026.jpg',
  },
  {
    pavilion: 'Germany',
    id: '2026-epcot-figment-revealed-germany',
    image: 'figment-world-showcase-germany-2026.jpg',
  },
  {
    pavilion: 'Italy',
    id: '2026-epcot-figment-revealed-italy',
    image: 'figment-world-showcase-italy-2026.jpg',
  },
  {
    pavilion: 'Mexico',
    id: '2026-epcot-figment-revealed-mexico',
    image: 'figment-world-showcase-mexico-2026.jpg',
  },
  {
    pavilion: 'Morocco',
    id: '2026-epcot-figment-revealed-morocco',
    image: 'figment-world-showcase-morocco-2026.jpg',
  },
] as const;

export const ownerSupplied2026Pins: ReferenceCatalogItem[] = [
  {
    id: '2026-epcot-world-showcase-figment-mystery-pin-set',
    category: 'pins',
    name: 'EPCOT World Showcase Figment Mystery Pin Set',
    year: 2026,
    resorts: ['Walt Disney World'],
    location: 'EPCOT — World Showcase',
    releaseDate: null,
    reportedOn: '2026-11-27',
    price: '$24.99',
    notes:
      'Each $24.99 box contains one of six revealed pavilion pins and one of six concealed mystery pins. The six revealed designs are listed individually; the concealed designs remain unidentified.',
    imageUrl: figmentMysteryPhoto,
    imageCredit: 'Owner-supplied photo',
    sourceUrl: figmentMysteryPhoto,
    sourceTitle: 'Owner-supplied EPCOT World Showcase Figment mystery pin set photo',
    additionalSources: [
      { title: figmentSetSourceTitle, url: figmentSetSource, reportedOn: '2026-11-27' },
    ],
  },
  ...figmentRevealedPins.map(({ pavilion, id, image }) => ({
    id,
    category: 'pins' as const,
    name: `EPCOT World Showcase Figment — ${pavilion} Pavilion Pin`,
    year: 2026,
    resorts: ['Walt Disney World'],
    location: `EPCOT — World Showcase — ${pavilion} Pavilion`,
    releaseDate: null,
    reportedOn: '2026-11-27',
    price: null,
    notes:
      'One of six revealed designs in the EPCOT World Showcase Figment reveal/conceal set. This descriptive title identifies the pavilion shown; the source does not provide separate official pin titles. The $24.99 price is for a box containing one revealed pin and one concealed mystery pin, not an individual pin.',
    imageUrl: `/api/storage/public-objects/reference-pins/epcot-figment-world-showcase-2026/${image}`,
    imageCredit: 'Owner-supplied photo, cropped from the set image',
    setImage: figmentSetImage,
    sourceUrl: figmentSetSource,
    sourceTitle: figmentSetSourceTitle,
  })),
];
