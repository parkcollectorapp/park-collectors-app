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
    expect(photoCredits).toHaveLength(100);
    expect(catalogPhotoCredit(withImageRelease(imagePath, '4')))
      .toBe('Catalog photo · via PicClick (eBay listing)');
  });

  it('does not label a photo unless its URL matches a manifest file and release', () => {
    expect(catalogPhotoCredit(withImageRelease(
      '/api/storage/public-objects/bucket-photos/4-other.jpg',
      '4',
    ))).toBeNull();
    expect(catalogPhotoCredit(withImageRelease(imagePath, '7')))
      .toBe('Catalog photo · via PicClick (eBay listing)');
  });

  it('labels the owner-corrected image shared by the 2015 and 2016 releases', () => {
    const correctedPath =
      '/api/storage/public-objects/bucket-photos/vampire-mickey-2015-2016-owner-corrected.jpg';
    const photo = {
      imageUrl: correctedPath,
      releases: [
        { id: '38', imageUrl: correctedPath },
        { id: '50', imageUrl: correctedPath },
        { id: '51', imageUrl: correctedPath },
      ],
    } as unknown as Parameters<typeof catalogPhotoCredit>[0];

    expect(catalogPhotoCredit(photo)).toBe('Catalog photo · via Owner-provided corrected photo');
  });

  it('labels the owner-provided 2024 Vampire Mickey image', () => {
    const photoPath =
      '/api/storage/public-objects/bucket-photos/vampire-mickey-2024-owner-provided.jpg';
    const photo = {
      imageUrl: photoPath,
      releases: [
        { id: 'vampire-mickey-pumpkin-2024-disneyland', imageUrl: photoPath },
        { id: 'vampire-mickey-pumpkin-2024-wdw', imageUrl: photoPath },
      ],
    } as unknown as Parameters<typeof catalogPhotoCredit>[0];

    expect(catalogPhotoCredit(photo)).toBe('Catalog photo · via Owner-provided photo');
  });
});
