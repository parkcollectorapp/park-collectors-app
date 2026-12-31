import type { AiRatingScores, Bucket } from '@workspace/api-client-react';
import guideData from './ownerCollectorGuide.json';
import photoCreditsData from './bucketPhotoCredits.json';

/**
 * The owner's collector guide, bundled from the same data the website is
 * served from (artifacts/api-server/src/data/ownerCollectorGuide.json,
 * exposed by the API as bucket.aiRatings via getAiRatingsForDesign).
 *
 * Resolution mirrors the website exactly, with one deliberate addition:
 * when the API response carries no owner-guide source yet — the deployed
 * API predates a guide entry that already exists in this file — the
 * bundled entry supplies the owner's ratings so the app shows the same
 * values the website shows once the API deploy lands. When the API does
 * return an owner source, its values win (they are identical).
 */

export interface OwnerGuideRating {
  designAppeal: number | null;
  overallAssessment: number | null;
  rarityLimitedProduction: number | null;
  interactiveFeatures: number | null;
  collectorValuePotential: number | null;
  overallRating: number;
}

interface OwnerGuide {
  source: string;
  asOf: string;
  provisionalOverallRatings: string[];
  ratingsAsOf: Record<string, string>;
  ratings: Record<string, OwnerGuideRating>;
}

const guide = guideData as unknown as OwnerGuide;

/** Mirrors getAiRatingsForDesign in artifacts/api-server/src/lib/aiRatings.ts. */
export function ownerGuideRatings(bucket: Pick<Bucket, 'id' | 'releases'>): AiRatingScores | null {
  const candidates = [bucket.id, ...bucket.releases.map((release) => release.id)];
  const ownerId = candidates.find((id) => Object.hasOwn(guide.ratings, id));
  if (!ownerId) return null;
  const scores = guide.ratings[ownerId];
  const source = guide.provisionalOverallRatings.includes(ownerId)
    ? `${guide.source} — Overall rating provisional`
    : guide.source;
  return {
    ...scores,
    source,
    model: "Owner's collector guide",
    generatedAt: `${guide.ratingsAsOf[ownerId] ?? guide.asOf}T00:00:00.000Z`,
    photoUsed: false,
  };
}

/** The ratings the website's Collector Ratings panel would show for this bucket. */
export function resolveCollectorRatings(bucket: Bucket): AiRatingScores | null {
  if (bucket.aiRatings?.source) return bucket.aiRatings;
  return ownerGuideRatings(bucket) ?? bucket.aiRatings;
}

interface PhotoCredit {
  id: number;
  file: string;
  source_name: string;
}

const photoCreditByFile = new Map(
  (photoCreditsData as unknown as PhotoCredit[]).map((credit) => [credit.file, credit.source_name]),
);

/** Port of the website's catalogPhotoCredit (lib/catalogPhotoCredits.ts). */
export function catalogPhotoCredit(bucket: Pick<Bucket, 'imageUrl' | 'releases'>): string | null {
  if (!bucket.imageUrl) return null;
  const imageFile = bucket.imageUrl.split(/[?#]/, 1)[0].split('/').at(-1);
  if (!imageFile) return null;
  const matchingRelease = bucket.releases.find((release) => release.imageUrl === bucket.imageUrl);
  if (!matchingRelease) return null;
  const source = photoCreditByFile.get(imageFile);
  return source ? `Catalog photo · via ${source}` : null;
}
