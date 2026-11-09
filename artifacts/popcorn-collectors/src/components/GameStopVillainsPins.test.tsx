import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { referenceCatalogItems, referenceItemById } from '@/lib/referenceCatalog';
import { ReferenceItemPhotos } from './ReferenceItemPhotos';

vi.mock('./CatalogChooser', () => ({
  ItemPhoto: ({ item }: { item: { imageUrl: string; name: string } }) => <img src={item.imageUrl} alt={item.name} />,
}));
afterEach(cleanup);
const pins = referenceCatalogItems.filter(item => item.id.startsWith('gamestop-villains-floral-'));

describe('owner-supplied GameStop Villains pins', () => {
  it('adds exactly six unique individual designs at the owner-supplied price', () => {
    expect(pins).toHaveLength(6);
    expect(new Set(referenceCatalogItems.map(item => item.id)).size).toBe(referenceCatalogItems.length);
    expect(new Set(pins.map(item => item.imageUrl)).size).toBe(6);
    for (const character of ['Yzma', 'Maleficent', 'Evil Queen', 'Ursula', 'Hades', 'Dr. Facilier']) {
      expect(pins.filter(pin => pin.name === `Disney Villains Floral Frame — ${character} Enamel Pin`)).toHaveLength(1);
    }
    for (const pin of pins) {
      expect(referenceItemById.get(pin.id)).toBe(pin);
      expect(pin.category).toBe('pins');
      expect(pin.location).toBe('GameStop');
      expect(pin.price).toBe('$10.99');
      expect(pin.releaseDate).toBeNull();
      expect(pin.year).toBeNull();
      expect(pin.resorts).toEqual([]);
      expect(pin.notes).toContain('Each package contains one enamel pin, not all six');
    }
  });
  it('shows the correct distinct individual and full-set photos on every pin page', () => {
    for (const pin of pins) {
      const view = render(<ReferenceItemPhotos item={pin} />);
      const photos = screen.getAllByRole('img');
      expect(photos).toHaveLength(2);
      expect(photos[0].getAttribute('src')).toBe(pin.imageUrl);
      expect(photos[1].getAttribute('src')).toBe(pin.setImage?.url);
      expect(pin.setImage?.url).toBe('/api/storage/public-objects/reference-photos/gamestop-villains-floral/set.jpg');
      expect(pin.imageUrl).not.toBe(pin.setImage?.url);
      view.unmount();
    }
  });
});
