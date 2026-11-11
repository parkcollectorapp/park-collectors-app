import type { ReferenceCatalogItem } from './reference-catalog';

/** Owner requested these two additions. Keep the unverified bag details empty:
 * search results for the 2025 party backpack are not evidence for a 2026 design. */
export const christmasPartyReleases2026: ReferenceCatalogItem[] = [
  {
    id: '2026-ears-mickeys-very-merry-christmas-party',
    category: 'ears',
    name: "2026 Mickey's Very Merry Christmas Party Loungefly Ear Headband",
    year: 2026,
    resorts: ['Walt Disney World'],
    location: 'Magic Kingdom — Emporium; party admission required',
    releaseDate: '2026-11-08',
    releaseStatus: 'announced',
    reportedOn: '2026-11-08',
    price: '$46.99',
    notes: 'Party-exclusive Loungefly ears featuring Mickey and Minnie, a removable peppermint-swirl bow with holly detail, and the 2026 party logo on the back. Reported available at the first 2026 party on November 8; merchandise is available while supplies last.',
    imageUrl: 'https://disneyparksblog.com/app/uploads/2026/10/2026-WDW-MVMCP-Merch-6-786x1080.jpg',
    imageCredit: 'Disney / Disney Parks Blog',
    sourceUrl: 'https://www.disneyfoodblog.com/2026/11/08/we-cant-believe-there-is-a-110-souvenir-at-mickeys-very-merry-christmas-party-in-disney-world/',
    sourceTitle: 'Disney Food Blog — 2026 Christmas party merchandise and prices',
    additionalSources: [{
      title: 'Disney Parks Blog — 2026 party dates and exclusive ear headband',
      url: 'https://disneyparksblog.com/wdw/mickeys-very-merry-christmas-party-dates-and-festive-details/',
      reportedOn: '2026-10-06',
    }],
  },
  {
    id: '2026-loungefly-mickeys-very-merry-christmas-party',
    category: 'loungefly',
    name: "2026 Mickey's Very Merry Christmas Party Loungefly",
    year: 2026,
    resorts: ['Walt Disney World'],
    location: "Magic Kingdom — Mickey's Very Merry Christmas Party",
    releaseDate: null,
    releaseStatus: 'announced',
    reportedOn: '2026-11-11',
    price: null,
    notes: 'Added to New Releases at the catalog owner’s request. The exact 2026 design, product photo, price, and release date have not yet been independently verified. No details or photos from the 2025 party bag have been substituted.',
    imageUrl: '',
    imageCredit: '',
    sourceUrl: '',
    sourceTitle: 'Owner-requested 2026 party Loungefly entry — product details pending',
  },
];
