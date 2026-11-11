import type { ReferenceCatalogItem } from './reference-catalog';

const sourceUrl = 'https://wdwnt.com/2026/11/new-villains-and-pirates-of-the-caribbean-medallions-arrive-at-disneyland-resort/';
const photo = (number: string) => `https://r2-media.wdwnt.com/2026/11/DLR-Villains-Pirates-Collectible-Medallions-${number}-edited-scaled.jpg`;

const designs = [
  {
    slug: 'villains-maleficent-dragon', name: 'Maleficent / Dragon Villains Medallion',
    group: 'Villains', location: 'Main Street Opera House — Main Street, U.S.A.',
    front: 'Maleficent against a Sleeping Beauty-inspired backdrop.',
    reverse: 'Maleficent in dragon form.', finish: 'Silver', photo: '5', reversePhoto: '7',
  },
  {
    slug: 'villains-ursula-vanessa', name: 'Ursula / Vanessa Villains Medallion',
    group: 'Villains', location: 'Main Street Opera House — Main Street, U.S.A.',
    front: 'Ursula against a Little Mermaid-inspired backdrop.',
    reverse: 'Vanessa, Ursula’s alternate form.', finish: 'Bronze', photo: '5', reversePhoto: '7',
  },
  {
    slug: 'villains-evil-queen-old-hag', name: 'Evil Queen / Old Hag Villains Medallion',
    group: 'Villains', location: 'Main Street Opera House — Main Street, U.S.A.',
    front: 'The Evil Queen against a Snow White-inspired backdrop.',
    reverse: 'The Evil Queen as the Old Hag.', finish: 'Gold', photo: '5', reversePhoto: '7',
  },
  {
    slug: 'villains-jafar-genie', name: 'Jafar / Genie Villains Medallion',
    group: 'Villains', location: 'Main Street Opera House — Main Street, U.S.A.',
    front: 'Jafar against an Aladdin-inspired backdrop.',
    reverse: 'Jafar in genie form.', finish: 'Gold', photo: '5', reversePhoto: '7',
  },
  {
    slug: 'pirates-skeletal-pirate-helm', name: 'Pirates of the Caribbean Skeletal Pirate at the Helm Medallion',
    group: 'Pirates of the Caribbean', location: 'Pieces of Eight — New Orleans Square, next to the Pirates of the Caribbean exit',
    front: 'A skeletal pirate steering a ship, with “Dead Men Tell No Tales” around the edge.',
    reverse: 'Pirates of the Caribbean logo.', finish: 'Bronze', photo: '17', reversePhoto: '19',
  },
  {
    slug: 'pirates-skeletal-pirate-treasure', name: 'Pirates of the Caribbean Skeletal Pirate on Treasure Medallion',
    group: 'Pirates of the Caribbean', location: 'Pieces of Eight — New Orleans Square, next to the Pirates of the Caribbean exit',
    front: 'A skeletal pirate sitting on a pile of treasure.',
    reverse: 'Pirates of the Caribbean logo.', finish: 'Rusty silver', photo: '17', reversePhoto: '19',
  },
  {
    slug: 'pirates-mickey', name: 'Pirates of the Caribbean Pirate Mickey Mouse Medallion',
    group: 'Pirates of the Caribbean', location: 'Pieces of Eight — New Orleans Square, next to the Pirates of the Caribbean exit',
    front: 'Mickey Mouse dressed as a pirate and ready for a duel.',
    reverse: 'Pirates of the Caribbean logo.', finish: 'Silver', photo: '17', reversePhoto: '19',
  },
  {
    slug: 'pirates-stitch', name: 'Pirates of the Caribbean Pirate Stitch Medallion',
    group: 'Pirates of the Caribbean', location: 'Pieces of Eight — New Orleans Square, next to the Pirates of the Caribbean exit',
    front: 'Stitch dressed as a pirate and sitting on a pile of treasure.',
    reverse: 'Pirates of the Caribbean logo.', finish: 'Gold', photo: '17', reversePhoto: '19',
  },
];

export const disneylandMedallionReleases2026: ReferenceCatalogItem[] = designs.map(design => ({
  id: `2026-medallions-dlr-${design.slug}`,
  category: 'medallions',
  name: design.name,
  year: 2026,
  resorts: ['Disneyland Resort'],
  location: `Disneyland Park — ${design.location}`,
  releaseDate: null,
  releaseStatus: 'available',
  reportedOn: '2026-11-09',
  price: '$10',
  notes: `${design.front} Reverse: ${design.reverse} ${design.finish} finish. $10 individually or $35 for all four ${design.group} designs at this machine. Reported available November 9, 2026; exact debut date unconfirmed. The source photos show all four designs together, not only this medallion.`,
  imageUrl: photo(design.photo),
  imageCredit: 'WDW News Today — four-design group photo',
  setImage: {
    url: photo(design.reversePhoto),
    caption: `${design.group} medallions — additional group view from the source report`,
    credit: 'WDW News Today',
  },
  sourceUrl,
  sourceTitle: 'Villains and Pirates of the Caribbean Medallions Arrive at Disneyland Resort',
}));
