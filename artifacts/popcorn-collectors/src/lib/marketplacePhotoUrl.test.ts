import { describe, expect, it } from 'vitest';
import { marketplacePhotoUrl } from './marketplacePhotoUrl';

describe('marketplacePhotoUrl', () => {
  it('requests derivatives only for seller listing photo endpoints', () => {
    expect(marketplacePhotoUrl('/api/marketplace/listing-photos/photo-id', 'thumbnail'))
      .toContain('/api/marketplace/listing-photos/photo-id?variant=thumbnail');
    expect(marketplacePhotoUrl('/api/collectors/listing-photos/photo-id?existing=1', 'thumbnail'))
      .toContain('/api/collectors/listing-photos/photo-id?existing=1&variant=thumbnail');
    expect(marketplacePhotoUrl('https://cdn.example.com/catalog.jpg', 'thumbnail'))
      .toBe('https://cdn.example.com/catalog.jpg');
    expect(marketplacePhotoUrl('/api/marketplace/listing-photos/photo-id'))
      .not.toContain('variant=thumbnail');
  });
});
