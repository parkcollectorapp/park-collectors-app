import photoCredits from '../data/bucketPhotoCredits.json';
import type { Bucket } from '@workspace/api-client-react';

type PhotoCredit = {
  id: number;
  file: string;
  source_name: string;
};

const photoCreditByFile = new Map(
  (photoCredits as PhotoCredit[]).map((credit) => [credit.file, credit.source_name]),
);

export function catalogPhotoCredit(bucket: Pick<Bucket, 'imageUrl' | 'releases'>): string | null {
  if (!bucket.imageUrl) return null;

  const imageFile = bucket.imageUrl.split(/[?#]/, 1)[0].split('/').at(-1);
  if (!imageFile) return null;

  const matchingRelease = bucket.releases.find(
    (release) => release.imageUrl === bucket.imageUrl && imageFile === `${release.id}.jpg`,
  );
  if (!matchingRelease) return null;

  const source = photoCreditByFile.get(imageFile);
  return source ? `Catalog photo · via ${source}` : null;
}
