import { describe, expect, it } from 'vitest';
import photoCredits from '../data/bucketPhotoCredits.json';
import { catalogPhotoCredit } from './catalogPhotoCredits';

const imagePath = '/api/storage/public-objects/bucket-photos/4.jpg';
const withImageRelease = (imageUrl: string, releaseId: string) => ({
  imageUrl,
  releases: [{ id: releaseId, imageUrl }],
}) as unknown as Parameters<typeof catalogPhotoCredit>[0];

describe('catalogPhotoCredit', () => {
  it('uses the exact source name from the verified photo manifest', () => {
    expect(photoCredits).toHaveLength(99);
    expect(catalogPhotoCredit(withImageRelease(imagePath, '4')))
      .toBe('Catalog photo · via PicClick (eBay listing)');
  });

  it('does not label a photo unless its URL matches a manifest file and release ID', () => {
    expect(catalogPhotoCredit(withImageRelease(
      '/api/storage/public-objects/bucket-photos/4-other.jpg',
      '4',
    ))).toBeNull();
    expect(catalogPhotoCredit(withImageRelease(imagePath, '7'))).toBeNull();
  });
});
