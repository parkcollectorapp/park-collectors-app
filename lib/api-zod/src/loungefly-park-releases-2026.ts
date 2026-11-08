import type { ReferenceCatalogItem } from './reference-catalog';

// Park availability verified against the linked 2026 reporting. Report dates
// are deliberately not treated as exact product debut dates.
type ParkRelease = {
  slug: string;
  name: string;
  reportedOn: string;
  resort: string;
  location: string;
  price: string;
  article: string;
  photo: string;
  notes: string;
  releaseDate?: string;
};

const releases: ParkRelease[] = [
  {
    slug: 'jollywood-gertie', name: 'Jollywood Nights Gertie Loungefly Novelty Bag',
    reportedOn: '2026-11-07', releaseDate: '2026-11-07', resort: 'Walt Disney World',
    location: "Disney's Hollywood Studios — Jollywood Nights event shop",
    price: '$100',
    article: '2026/11/07/photos-the-2026-jollywood-nights-merchandise-collection-has-arrived/',
    photo: '2026/11/2026-wdw-dhs-hollywood-studios-jollywood-nights-merchandise-gertie-loungefly-2-1024x756.jpg',
    notes: 'Gertie-shaped holiday bag with a Santa hat, red strap, and Jollywood Nights 2026 branding. Event-exclusive merchandise; the report confirms purchases required a party wristband. Limit one per transaction.',
  },
  {
    slug: 'chip-teacup', name: 'Chip Teacup Loungefly Bag with Belle Topper',
    reportedOn: '2026-11-05', resort: 'Walt Disney World',
    location: "Disney's Hollywood Studios — Mickey's of Hollywood",
    price: '$100',
    article: '2026/11/05/be-our-guest-and-check-out-disney-worlds-new-chip-loungefly/',
    photo: '2026/11/2026-wdw-Disney-Hollywood-Studios-Mickeys-of-Hollywood-Chip-Loungefly-11-scaled.jpg',
    notes: "Beauty and the Beast teacup-shaped bag recreating Chip, with his nose forming the handle and a Belle topper. Reported newly available during the film's 35th anniversary year.",
  },
  {
    slug: 'fall-minnie', name: 'Fall Minnie Mouse Corduroy Loungefly Mini Backpack',
    reportedOn: '2026-08-09', resort: 'Disneyland Resort',
    location: 'Downtown Disney — World of Disney',
    price: '$90',
    article: '2026/08/09/tons-of-halloween-and-fall-merchandise-has-arrived-at-disneyland-resort/',
    photo: '2026/08/2026-dlr-disneyland-resort-halloween-time-fall-merchandise-loungefly-minnie-backpack-4-scaled.jpg',
    notes: 'Cream-and-brown Minnie design with a seasonal bow, leaf appliqués, and autumnal lining. Also documented at the Magic Kingdom Emporium on September 22, 2026; one design, not separate coast-specific catalog entries.',
  },
  {
    slug: 'fall-backpack-charm', name: 'Fall Loungefly Mini Backpack Bag Charm',
    reportedOn: '2026-08-09', resort: 'Disneyland Resort',
    location: 'Downtown Disney — World of Disney',
    price: '$25',
    article: '2026/08/09/tons-of-halloween-and-fall-merchandise-has-arrived-at-disneyland-resort/',
    photo: '2026/08/2026-dlr-disneyland-resort-halloween-time-fall-merchandise-hat-ears-bag-keychain-5-scaled.jpg',
    notes: 'Miniature backpack keychain with ears and an autumnal pattern. This is a bag charm, not the full-size Fall Minnie backpack.',
  },
  {
    slug: 'mnsshp-headless-horseman', name: '2026 Headless Horseman Loungefly Crossbody Bag',
    reportedOn: '2026-08-07', releaseDate: '2026-08-07', resort: 'Walt Disney World',
    location: "Magic Kingdom — Star Traders, Mickey's Not-So-Scary Halloween Party",
    price: '$90',
    article: '2026/08/07/heres-all-the-merchandise-at-mickeys-not-so-scary-halloween-party-2026/',
    photo: '2026/08/2026-wdw-disney-world-mnsshp-mickeys-not-so-scary-halloween-party-merchandise-bag-hat-shirt-frame-mickey-plush-4-scaled.jpg',
    notes: 'Party merchandise featuring the Headless Horseman on the front, the event logo on the back, and an orange branded strap. Documented at the first 2026 party.',
  },
  {
    slug: 'tinker-bell-floral-crossbody', name: 'Tinker Bell Floral Filigree Loungefly Crossbody Bag',
    reportedOn: '2026-05-06', resort: 'Walt Disney World',
    location: 'EPCOT — Creations Shop',
    price: '$80',
    article: '2026/05/06/complete-your-look-with-the-new-disney-loungefly-bags/',
    photo: '2026/05/2026-wdw-EPCOT-Creations-Shop-Loungefly-Tinker-Bell-5-scaled.jpg',
    notes: 'Floral filigree crossbody with a golden Tinker Bell snap closure and pom-pom charms. The same design was reported at the Disneyland Park Emporium on May 26, 2026.',
  },
  {
    slug: 'mickey-charm-handbag', name: 'Mickey Mouse Charm Loungefly Handbag',
    reportedOn: '2026-05-06', resort: 'Walt Disney World',
    location: 'EPCOT — Creations Shop',
    price: '$80',
    article: '2026/05/06/complete-your-look-with-the-new-disney-loungefly-bags/',
    photo: '2026/05/2026-wdw-EPCOT-Creations-Shop-Loungefly-Mickey-Mouse-3-scaled.jpg',
    notes: "Mickey-pattern handbag with five Mickey charms on the front and Mickey's name on the strap.",
  },
  {
    slug: 'aulani-duffy-backpack', name: 'Aulani Duffy Loungefly Backpack',
    reportedOn: '2026-05-03', resort: 'Disneyland Resort',
    location: 'Downtown Disney — Storyland Boutique',
    price: '$95',
    article: '2026/05/03/a-duffy-loungefly-backpack-and-new-blind-boxes-arrived-in-downtown-disney/',
    photo: '2026/05/2026-dlr-disneyland-resort-downtown-disney-storyland-boutique-aulani-duffy-loungefly-backpack-3-scaled.jpg',
    notes: 'Duffy-shaped backpack wearing a tropical button-up shirt, with Aulani logos on the back. This source documents its 2026 Disneyland Resort arrival, not its original Aulani debut date.',
  },
  {
    slug: 'old-key-west-orange-bird', name: 'Old Key West Orange Bird Loungefly Backpack',
    reportedOn: '2026-05-01', resort: 'Walt Disney World',
    location: "Disney's Old Key West Resort — Conch Flats General Store",
    price: '$80',
    article: '2026/05/01/a-new-disneys-old-key-west-resort-collection-debuted-at-the-conch-flats-general-store/',
    photo: '2026/05/2026-wdw-disney-world-disneys-old-key-west-resort-merchandise-collection-orange-bird-loungefly-backpack-2-scaled.jpg',
    notes: 'White backpack with orange flowers, blue trim, and a Welcome to Florida Orange Bird front-pocket design featuring resort imagery.',
  },
  {
    slug: 'old-key-west-lighthouse-charm', name: 'Old Key West Lighthouse Loungefly Backpack Charm',
    reportedOn: '2026-05-01', resort: 'Walt Disney World',
    location: "Disney's Old Key West Resort — Conch Flats General Store",
    price: '$25',
    article: '2026/05/01/a-new-disneys-old-key-west-resort-collection-debuted-at-the-conch-flats-general-store/',
    photo: '2026/05/2026-wdw-disney-world-disneys-old-key-west-resort-merchandise-collection-orange-bird-loungefly-17-scaled.jpg',
    notes: 'Miniature Loungefly backpack charm themed to the resort lighthouse. Separate accessory, not the full-size Orange Bird backpack.',
  },
  {
    slug: 'grand-californian-hiking', name: 'Grand Californian Hiking Loungefly Mini Backpack',
    reportedOn: '2026-04-05', resort: 'Disneyland Resort',
    location: "Disney's Grand Californian Hotel & Spa — Acorns, Gifts & Goods",
    price: '$88',
    article: '2026/04/05/fans-will-go-wild-for-this-new-grand-californian-loungefly-mini-backpack/',
    photo: '2026/04/2026-dlr-DIsney-Grand-Californian-Loungefly-Mini-Backpack-1-scaled.jpg',
    notes: 'Hiking-inspired resort backpack with wilderness patches, acorn-shaped snaps, brown faux-leather straps, and a pennant-patterned lining.',
  },
  {
    slug: 'boardwalk-carousel', name: "Disney's BoardWalk Carousel Loungefly Crossbody Bag",
    reportedOn: '2026-04-04', resort: 'Walt Disney World',
    location: "Disney's BoardWalk — Screen Door General Store",
    price: '$80',
    article: '2026/04/04/take-a-look-at-the-new-disneys-boardwalk-merchandise-collection/',
    photo: '2026/04/2026-wdw-disney-world-disneys-boardwalk-screen-door-general-store-merchandise-collection-crossbody-bag-1-scaled.jpg',
    notes: 'Carousel-themed crossbody featuring Mickey, Minnie, BoardWalk branding, and a striped lining. Not the Main Street trolley bag.',
  },
  {
    slug: 'minnie-bag-coin-purse', name: 'Minnie Mouse Loungefly Bag with Coin Purse',
    reportedOn: '2026-02-03', resort: 'Walt Disney World',
    location: "Disney's Hollywood Studios — Mickey's of Hollywood",
    price: '$65',
    article: '2026/02/03/get-chic-with-loungeflys-new-minnie-mouse-bag-with-coin-purse/',
    photo: '2026/02/2026-wdw-disney-world-hollywood-studios-mickeys-of-loungefly-minnie-mouse-bag-coin-purse-7.jpg',
    notes: "Black-and-white polka-dot bag with Minnie peeking from the bottom, a red lining, and a matching coin purse with her bow and autograph.",
  },
  {
    slug: 'pooh-bag-coin-purse', name: 'Winnie the Pooh Corduroy Loungefly Bag with Coin Purse',
    reportedOn: '2026-01-29', resort: 'Walt Disney World',
    location: 'Disney Springs — World of Disney',
    price: '$65',
    article: '2026/01/29/a-pooh-bear-loungefly-bag-with-coin-purse-has-arrived-in-disney-springs/',
    photo: '2026/01/2026-wdw-disney-world-of-springs-loungefly-bag-coin-purse-winnie-the-pooh-bear-7-scaled.jpg',
    notes: 'Corduroy bag with brown faux-leather trim, Pooh appliqué, Hundred Acre Wood lining, bee-pattern strap, and a Hunny-pot coin purse.',
  },
];

export const loungeflyParkReleases2026: ReferenceCatalogItem[] = releases.map(release => ({
  id: `2026-loungefly-${release.slug}`,
  category: 'loungefly',
  name: release.name,
  year: 2026,
  resorts: release.slug === 'fall-minnie' || release.slug === 'tinker-bell-floral-crossbody'
    ? ['Walt Disney World', 'Disneyland Resort'] : [release.resort],
  location: release.location,
  releaseDate: release.releaseDate ?? null,
  reportedOn: release.reportedOn,
  price: release.price,
  notes: `${release.notes} ${release.releaseDate ? '' : 'Exact debut date unconfirmed; the report documents 2026 park availability.'}`.trim(),
  imageUrl: `https://mickeyblog.com/wp-content/uploads/${release.photo}`,
  imageCredit: 'MickeyBlog',
  sourceUrl: `https://mickeyblog.com/${release.article}`,
  sourceTitle: `MickeyBlog — ${release.name} park availability report`,
}));
