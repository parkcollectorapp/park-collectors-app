import type { ReferenceCatalogItem } from './reference-catalog';

type EarRelease = {
  slug: string;
  name: string;
  reportedOn: string;
  location: string;
  price: string | null;
  article: string;
  photo: string;
  notes: string;
  resort?: string;
  releaseDate?: string;
};

// Keep report dates separate from debut dates. These are additions to, not
// replacements for, the existing catalog; stable IDs preserve member saves.
const releases: EarRelease[] = [
  {
    slug: 'jollywood-gertie-duffy', name: '2026 Jollywood Nights Gertie & Santa Duffy Loungefly Ear Headband',
    reportedOn: '2026-11-07', releaseDate: '2026-11-07',
    location: "Disney's Hollywood Studios — Jollywood Nights event shop near Frozen Fractal Gifts",
    price: '$46.99',
    article: '2026/11/07/photos-the-2026-jollywood-nights-merchandise-collection-has-arrived/',
    photo: '2026/11/2026-wdw-dhs-hollywood-studios-jollywood-nights-merchandise-gertie-duffy-ollie-minnie-ears-1-1-1024x726.jpg',
    notes: 'Event-exclusive ears featuring Gertie and Santa Duffy, with a detachable bow and golden ornament decoration. Documented at the first 2026 party; a party wristband was required to shop. Limit two per transaction.',
  },
  {
    slug: 'merry-menagerie', name: '2026 Animal Kingdom Merry Menagerie Minnie Ear Headband',
    reportedOn: '2026-11-03',
    location: "Disney's Animal Kingdom — Island Mercantile",
    price: '$38.99',
    article: '2026/11/03/new-merry-menagerie-merchandise-arrives-at-disneys-animal-kingdom/',
    photo: '2026/11/Animal-Kingdom-Merry-Menagerie-Merchandise-Holidays-Christmas-2026-Island-Mercantile-28.jpg',
    notes: 'Arctic fox and penguin ears with a removable iridescent white bow. The side is marked Animal Kingdom Merry Menagerie 2026.',
  },
  {
    slug: 'pooh-pals-holiday', name: 'Winnie the Pooh & Pals Holiday Ear Headband',
    reportedOn: '2026-10-30',
    location: "Disney's Animal Kingdom — Island Mercantile",
    price: '$38.99',
    article: '2026/10/30/new-winnie-the-pooh-holiday-collection-arrives-at-disneys-animal-kingdom/',
    photo: '2026/10/Winnie-the-Pooh-Holiday-Collection-Christmas-Animal-Kingdom-Island-Mercantile-2026-25.jpg',
    notes: 'Light-blue ears featuring Pooh characters inside Christmas ornaments, with a blue sequined bow.',
  },
  {
    slug: 'chip-dale-plush-acorn', name: "Chip 'n Dale Plush Acorn Headband",
    reportedOn: '2026-10-05',
    location: 'Disney Springs — World of Disney',
    price: '$36.99',
    article: '2026/10/05/adorable-new-chip-n-dale-ear-headband-arrives-in-disney-world/',
    photo: '2026/10/Disney-Springs-World-of-Disney-Chip-and-Dale-Headband-Ears-6.jpg',
    notes: "Plush Chip and Dale clutch an acorn on top of this character headband. This is the plush design, not the faux-leather Chip and Dale ears with an acorn bow already in the catalog.",
  },
  {
    slug: 'mnsshp-villains-bat', name: "2026 Mickey's Not-So-Scary Halloween Party Ear Headband",
    reportedOn: '2026-08-07', releaseDate: '2026-08-07',
    location: "Magic Kingdom — Star Traders, Mickey's Not-So-Scary Halloween Party",
    price: '$46.99',
    article: '2026/08/07/heres-all-the-merchandise-at-mickeys-not-so-scary-halloween-party-2026/',
    photo: '2026/08/2026-wdw-disney-world-mnsshp-mickeys-not-so-scary-halloween-party-merchandise-ears-1-scaled.jpg',
    notes: 'Black party-exclusive headband with Hades, Mickey, the Headless Horseman, Oogie Boogie, and other event icons. A Mickey bat replaces the traditional center bow.',
  },
  {
    slug: 'canada-embroidered-scarf', name: 'Canada Pavilion Embroidered Scarf-Bow Ear Headband',
    reportedOn: '2026-05-19',
    location: 'EPCOT — Canada Pavilion, Northwest Mercantile',
    price: '$36.99',
    article: '2026/05/19/rep-your-favorite-pavilion-with-the-new-canada-ears/',
    photo: '2026/05/2026-wdw-disney-world-epcot-canada-pavilion-northwest-mercantile-minnie-ears-headband-6-scaled-e1779205739419.jpg',
    notes: 'Black simulated-leather ears embroidered with red maple leaves, snowflakes, mountains, hockey sticks, and paws. Finished with a fringed scarf-style bow. Different from the Chip and Dale poutine design.',
  },
  {
    slug: 'old-key-west-lighthouse', name: 'Old Key West Orange & Lighthouse Loungefly Minnie Ears',
    reportedOn: '2026-05-01',
    location: "Disney's Old Key West Resort — Conch Flats General Store",
    price: '$44.99',
    article: '2026/05/01/a-new-disneys-old-key-west-resort-collection-debuted-at-the-conch-flats-general-store/',
    photo: '2026/05/2026-wdw-disney-world-disneys-old-key-west-resort-merchandise-collection-orange-bird-loungefly-ears-1-scaled.jpg',
    notes: 'Fruit and embroidered orange flowers with blue trim, a cloud-pattern bow, and a resort lighthouse decoration.',
  },
  {
    slug: 'three-caballeros', name: 'The Three Caballeros Mexico Pavilion Ear Headband',
    reportedOn: '2026-04-27',
    location: 'EPCOT — Mexico Pavilion, Plaza de los Amigos',
    price: '$39.99',
    article: '2026/04/27/new-three-caballeros-ears-debut-in-the-mexico-pavilion-at-epcot/',
    photo: '2026/04/The-Three-Caballeros-Ears-Headband-Mexico-Pavilion-EPCOT-11.jpg',
    notes: 'Panchito, Donald Duck, and José Carioca wear sombreros on this character headband. The band includes the Mexico Pavilion logo.',
  },
  {
    slug: 'finding-nemo-seagulls', name: 'Finding Nemo Seagulls Headband',
    reportedOn: '2026-04-22',
    location: "Disney's Animal Kingdom — Island Mercantile",
    price: '$36.99',
    article: '2026/04/22/new-finding-nemo-seagull-ears-fly-into-animal-kingdom/',
    photo: '2026/04/2026-wdw-ak-finding-Nemo-ears6-scaled.jpg',
    notes: 'Three plush seagulls with yellow beaks and feet perch on a seafoam headband patterned with the word Mine.',
  },
  {
    slug: 'pop-century-cd', name: 'Pop Century CD Floral Minnie Ear Headband',
    reportedOn: '2026-04-20',
    location: "Disney's Pop Century Resort — Everything Pop Shopping and Dining",
    price: '$36.99',
    article: '2026/04/20/get-colorful-with-the-new-disneys-pop-century-resort-merchandise/',
    photo: '2026/04/2026-wdw-disney-world-disneys-pop-century-resort-merchandise-ears-shirt-jacket-water-bottle-2-scaled-e1776709714765.jpg',
    notes: 'CD-shaped ears with colorful flowers, a red-orange bow, an iridescent band, and a Pop Century resort charm.',
  },
  {
    slug: 'boardwalk-carousel', name: "Disney's BoardWalk Carousel Loungefly Minnie Ears",
    reportedOn: '2026-04-04',
    location: "Disney's BoardWalk — Screen Door General Store",
    price: '$46.99',
    article: '2026/04/04/take-a-look-at-the-new-disneys-boardwalk-merchandise-collection/',
    photo: '2026/04/2026-wdw-disney-world-disneys-boardwalk-screen-door-general-store-merchandise-collection-ears-1-scaled.jpg',
    notes: 'Mickey and Minnie ride a carousel on these ears, with red-and-white striped trim and bow, and BoardWalk branding on the back.',
  },
  {
    slug: 'lion-king-simba', name: 'The Lion King Simba Geometric Ear Headband',
    reportedOn: '2026-03-30',
    location: 'Magic Kingdom — Fantasy Faire',
    price: '$36.99',
    article: '2026/03/30/go-wild-over-new-lion-king-ears-at-magic-kingdom/',
    photo: '2026/03/2026-wdw-magic-kingdom-fantasy-faire-lion-king4-scaled.jpg',
    notes: 'Simba and geometric artwork on neutral-toned ears with a navy bow, raffia-textured edging, and a brown-and-yellow band.',
  },
  {
    slug: 'up-wilderness-explorers', name: 'Up Wilderness Explorers Russell Ear Headband',
    reportedOn: '2026-03-26',
    location: 'Disney Springs — World of Disney',
    price: '$36.99',
    article: '2026/03/26/new-up-big-hero-6-minnie-ears-arrive-in-disney-springs/',
    photo: '2026/03/Up-Wilderness-Explorers-Minnie-Ears-World-of-Disney-Springs-9.jpg',
    notes: 'Yellow ears covered with Wilderness Explorer badges, inspired by Russell and his uniform from Up.',
  },
  {
    slug: 'black-mickey-head-loungefly', name: 'Black Glitter Mickey Head Loungefly Ear Headband',
    reportedOn: '2026-03-24',
    location: 'Magic Kingdom — Main Street Cinema',
    price: '$46.99',
    article: '2026/03/24/match-your-mickey-loungefly-bag-with-magic-kingdoms-new-ears/',
    photo: '2026/03/2026-wdw-disney-world-magic-kingdom-main-street-cinema-loungefly-mickey-head-bag-ears-6-scaled.jpg',
    notes: 'Sparkling black Mickey-head silhouettes on a black band with a Disney Loungefly logo plate, designed to match the Mickey-head crossbody bag. Not the Crocs headband.',
  },
  {
    slug: 'world-of-frozen-embroidered', name: 'World of Frozen Blue Embroidered Ear Headband',
    reportedOn: '2026-03-14', resort: 'Disneyland Paris',
    location: 'Disney Adventure World — World of Frozen, Fjord View / Arendelle Boutique',
    price: '€35',
    article: '2026/03/14/lets-shop-through-the-world-of-frozens-merchandise/',
    photo: '2026/03/2026-dlp-disneyland-paris-world-of-frozen-fjord-view-merchandise-ears-bag-olaf-plush-10-scaled.jpg',
    notes: 'Dark-blue ears with embroidered icons, a decorative center bow, and World of Frozen branding. Shown in the March 2026 merchandise preview; distinct from the floral metal-outline Frozen ears.',
  },
  {
    slug: 'rapunzel-braided-floral', name: 'Rapunzel Braided Floral Ear Headband',
    reportedOn: '2026-03-14', resort: 'Disneyland Paris',
    location: 'Disney Adventure World — Adventure Way, Rapunzel merchandise stand',
    price: null,
    article: '2026/03/14/get-royal-with-the-rapunzel-merchandise-stand-in-disney-adventure-world/',
    photo: '2026/03/2026-dlp-disneyland-paris-disney-adventure-world-rapunzel-merchandise-stand-pascal-13-scaled.jpg',
    notes: "Floral appliqués, a puffy bow, crown charm, and yellow braided edging inspired by Rapunzel's hair. Documented in the March 2026 merchandise preview; the report does not provide a price.",
  },
  {
    slug: 'world-of-frozen-snowgie', name: 'World of Frozen Knit Snowgie Headband',
    reportedOn: '2026-03-14', resort: 'Disneyland Paris',
    location: 'Disney Adventure World — World of Frozen, Fjord View / Arendelle Boutique',
    price: '€25',
    article: '2026/03/14/lets-shop-through-the-world-of-frozens-merchandise/',
    photo: '2026/03/2026-dlp-disneyland-paris-disney-adventure-world-of-frozen-merchandise-9-scaled.jpg',
    notes: 'Knitted Snowgie character headband shown in the March 2026 World of Frozen merchandise preview. A plush character headband rather than traditional circular Minnie ears.',
  },
  {
    slug: 'world-of-frozen-olaf', name: 'World of Frozen Knit Olaf Headband',
    reportedOn: '2026-03-14', resort: 'Disneyland Paris',
    location: 'Disney Adventure World — World of Frozen, Fjord View / Arendelle Boutique',
    price: null,
    article: '2026/03/14/lets-shop-through-the-world-of-frozens-merchandise/',
    photo: '2026/03/2026-dlp-disneyland-paris-disney-adventure-world-of-frozen-merchandise-334-scaled.jpg',
    notes: 'Knitted Olaf character headband documented in the March 2026 World of Frozen merchandise preview. The source does not provide its price.',
  },
  {
    slug: 'chip-dale-canada-poutine', name: "Chip 'n Dale Canada Poutine Plaid Ear Headband",
    reportedOn: '2026-01-02',
    location: 'EPCOT — Canada Pavilion merchandise stand',
    price: '$36.99',
    article: '2026/01/02/mad-about-plaid-we-love-these-chip-n-dale-poutine-ears/',
    photo: '2026/01/2026-wdw-epcot-chip-dale-ears-11-scaled.jpg',
    notes: 'Red-and-navy plaid ears with maple leaves, Chip and Dale enjoying poutine, a Poutine Is My Routine slogan, and a fuzzy red bow.',
  },
];

export const earsParkReleases2026: ReferenceCatalogItem[] = releases.map(item => ({
  id: `2026-ears-${item.slug}`,
  category: 'ears',
  name: item.name,
  year: 2026,
  resorts: [item.resort ?? 'Walt Disney World'],
  location: item.location,
  releaseDate: item.releaseDate ?? null,
  reportedOn: item.reportedOn,
  price: item.price,
  notes: `${item.notes}${item.releaseDate ? '' : ' Exact debut date unconfirmed; report date is not the release date.'}`,
  imageUrl: `https://mickeyblog.com/wp-content/uploads/${item.photo}`,
  imageCredit: 'MickeyBlog',
  sourceUrl: `https://mickeyblog.com/${item.article}`,
  sourceTitle: `MickeyBlog — ${item.name} merchandise report`,
}));
