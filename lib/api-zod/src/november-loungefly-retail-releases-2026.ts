import type { ReferenceCatalogItem } from './reference-catalog';

const sourceUrl = 'https://www.disneyfoodblog.com/2026/11/05/every-new-disney-loungefly-releasing-in-november-full-list-prices/';
const releases = [
  {
    slug: 'wall-e-eve', name: 'Disney Pixar WALL-E EVE Loungefly Mini Backpack',
    price: '$90', image: 'boxlunxh-1', retailer: 'BoxLunch',
    description: 'EVE-shaped front pocket with movable arms. The article identifies this design as a BoxLunch exclusive.',
  },
  {
    slug: 'russell-wilderness-explorer', name: 'Russell Wilderness Explorer Loungefly Mini Backpack',
    price: '$90', image: 'boxlunch-2', retailer: 'BoxLunch',
    description: 'Wilderness Explorer uniform design with a Grape Soda pin detail and a removable Dug coin purse.',
  },
  {
    slug: 'tangled-light-up-lantern-scene', name: 'Tangled Light-Up Lantern Scene Loungefly Mini Backpack',
    price: '$90', image: 'boxlunch-3', retailer: 'BoxLunch',
    description: 'Rapunzel and Flynn Rider in the lantern scene, with light-up lantern details.',
  },
  {
    slug: 'cinderella-castle-door', name: 'Cinderella Castle Door Loungefly Mini Backpack',
    price: '$90', image: 'boxlunch-5', retailer: 'BoxLunch',
    description: 'Opening castle doors reveal Cinderella and her glass slipper. Printed lining includes Cinderella and her mouse friends. Distinct from the park’s light-up castle backpack.',
  },
  {
    slug: 'kingdom-hearts-character', name: 'Kingdom Hearts Character Loungefly Mini Backpack',
    price: '$85', image: 'boxlunch-6', retailer: 'BoxLunch',
    description: 'All-over Kingdom Hearts character print with front zippered and side pockets. The separately mentioned matching wallet is not included in this backpack listing.',
  },
  {
    slug: '101-dalmatians-puppy-roses', name: '101 Dalmatians Puppy Roses Loungefly Mini Backpack',
    price: '$85', image: 'boxlunch-7', retailer: 'BoxLunch',
    description: 'Dalmatian puppies, roses, paw prints and musical-note details with embroidered accents.',
  },
  {
    slug: 'mickey-mouse-3d-ears-tooled', name: 'Mickey Mouse 3D Ears Tooled Loungefly Mini Backpack',
    price: '$85', image: 'boxlunch-8', retailer: 'BoxLunch',
    description: 'Black-on-black tooled design with Mickey heads, flowers, leaves and three-dimensional Mickey ears.',
  },
  {
    slug: 'winnie-the-pooh-watercolor', name: 'Winnie the Pooh Watercolor Loungefly Mini Backpack',
    price: '$85', image: 'boxlunch-9', retailer: 'BoxLunch',
    description: 'Watercolor-style Pooh and friends artwork with flowers, embroidered details and a sliding balloon feature.',
  },
  {
    slug: 'tangled-stained-glass-rapunzel-flynn', name: 'Tangled Stained Glass Rapunzel and Flynn Loungefly Backpack',
    price: '$85', image: 'boxlunch-10', retailer: 'BoxLunch',
    description: 'Rapunzel and Flynn in a stained-glass-style design with flowers and lanterns. Distinct from the light-up lantern-scene backpack.',
  },
  {
    slug: 'winnie-the-pooh-eeyore-flowers', name: 'Winnie the Pooh Eeyore Flowers Loungefly Mini Backpack',
    price: '$53', image: 'boxlunch-11', retailer: 'Hot Topic',
    description: 'Eeyore artwork with balloons, bubbles and flowers in soft watercolor tones. The article identifies this design as a Hot Topic exclusive.',
  },
];

export const novemberLoungeflyRetailReleases2026: ReferenceCatalogItem[] = releases.map(release => ({
  id: `2026-loungefly-november-retail-${release.slug}`,
  category: 'loungefly',
  name: release.name,
  year: 2026,
  resorts: [],
  location: release.retailer,
  releaseDate: null,
  releaseStatus: 'available',
  reportedOn: '2026-11-05',
  price: release.price,
  notes: `${release.description} Reported available at ${release.retailer} on November 5, 2026; exact debut date unconfirmed. Theme-park availability is not established by this report. Price is as reported; current retailer pricing and stock may change.`,
  imageUrl: `https://www.disneyfoodblog.com/wp-content/uploads/2026/11/${release.image}-458x600.jpg`,
  imageCredit: `©${release.retailer}, via Disney Food Blog`,
  sourceUrl,
  sourceTitle: 'Every NEW Disney Loungefly Releasing in November (FULL LIST + Prices)',
}));
