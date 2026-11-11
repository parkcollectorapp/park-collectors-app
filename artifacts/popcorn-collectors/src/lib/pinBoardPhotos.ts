import type { ReferenceCatalogItem } from './referenceCatalog';

const preparedPins = new Set([
  'gamestop-villains-floral-yzma',
  'gamestop-villains-floral-maleficent',
  'gamestop-villains-floral-evil-queen',
  'gamestop-villains-floral-ursula',
  'gamestop-villains-floral-hades',
  'gamestop-villains-floral-dr-facilier',
  'gamestop-aristocats-musical-notes-duchess-thomas-omalley',
  'gamestop-aristocats-musical-notes-marie',
  'gamestop-aristocats-musical-notes-berlioz',
  'gamestop-aristocats-musical-notes-toulouse',
  '2026-pins-066',
  '2026-pins-084',
  '2026-pins-090',
]);

const ownerParkPins = new Set(['2026-pins-066', '2026-pins-090', '2026-pins-105']);

/** Board-only presentation: never replace original evidence/detail photos. */
export function pinBoardPhoto(item: ReferenceCatalogItem): ReferenceCatalogItem {
  if (item.category === 'pins' && ownerParkPins.has(item.id)) {
    return {
      ...item,
      imageUrl: `/api/storage/public-objects/reference-photos/digitize-parks-owner/${item.id}-board.png`,
    };
  }
  if (item.category !== 'pins' || !preparedPins.has(item.id)) return item;
  return {
    ...item,
    imageUrl: `/api/storage/public-objects/reference-photos/pin-board-cutouts/${item.id}.png`,
  };
}
