import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { referenceCatalogItems } from '@/lib/referenceCatalog';
import { ReferenceItemPhotos } from './ReferenceItemPhotos';

vi.mock('./CatalogChooser', () => ({
  ItemPhoto: ({item}: {item: {imageUrl: string; name: string}}) => <img src={item.imageUrl} alt={item.name} />,
}));
afterEach(cleanup);

describe('pin individual and set photos', () => {
  it('shows both distinct photos for each of the six GameStop pins', () => {
    const pins = referenceCatalogItems.filter(item => item.id.startsWith('gamestop-aristocats-'));
    for (const item of pins) {
      const view = render(<ReferenceItemPhotos item={item} />);
      const images = screen.getAllByRole('img');
      expect(images).toHaveLength(2);
      expect(images[0].getAttribute('src')).toBe(item.imageUrl);
      expect(images[1].getAttribute('src')).toBe(item.setImage?.url);
      expect(screen.getByRole('heading', {name: 'Individual pin'})).toBeTruthy();
      expect(screen.getByRole('heading', {name: 'Complete set / assortment'})).toBeTruthy();
      expect(screen.getByText(/Package contains one enamel pin, not the full set/)).toBeTruthy();
      view.unmount();
    }
  });
  it('leaves other catalog entries with their existing single photo', () => {
    const item = referenceCatalogItems.find(item => !item.setImage)!;
    render(<ReferenceItemPhotos item={item} />);
    expect(screen.getAllByRole('img')).toHaveLength(1);
    expect(screen.queryByText('Complete set / assortment')).toBeNull();
  });
  it('shows the front and reverse photos for a sourced medallion', () => {
    const item = referenceCatalogItems.find(item => item.id === 'dmc-medallion-408')!;
    render(<ReferenceItemPhotos item={item} />);
    const images = screen.getAllByRole('img');
    expect(images).toHaveLength(2);
    expect(images[0].getAttribute('src')).toBe(item.imageUrl);
    expect(images[1].getAttribute('src')).toBe(item.additionalImages?.[0]?.url);
    expect(screen.getByRole('heading', { name: 'Back' })).toBeTruthy();
  });
});
