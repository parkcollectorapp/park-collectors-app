import aiRatingData from "../data/ai-ratings.json" with { type: "json" };
import ownerGuide from "../data/ownerCollectorGuide.json";

export interface AiRatingValues {
  designAppeal: number;
  overallAssessment: number;
  rarityLimitedProduction: number;
  interactiveFeatures: number;
  collectorValuePotential: number;
  overallRating: number;
  photoUsed: boolean;
}

interface AiRatingDataset {
  model: string;
  generatedAt: string;
  scores: Record<string, AiRatingValues>;
}

const dataset = aiRatingData as AiRatingDataset;

export function getAiRatingsForDesign(designId: string, releaseIds: string[] = [], requestedReleaseId?: string) {
  // Match the owner's original release ID even when it shares a design page.
  const candidates = requestedReleaseId && [designId, ...releaseIds].includes(requestedReleaseId)
    ? [requestedReleaseId, designId, ...releaseIds] : [designId, ...releaseIds];
  const ownerId = candidates.find(id => Object.hasOwn(ownerGuide.ratings, id));
  if (ownerId) {
    const scores = ownerGuide.ratings[ownerId as keyof typeof ownerGuide.ratings];
    const source = ownerGuide.provisionalOverallRatings.includes(ownerId)
      ? `${ownerGuide.source} — Overall rating provisional` : ownerGuide.source;
    return { ...scores, source, model: "Owner's collector guide",
      generatedAt: `${(ownerGuide.ratingsAsOf as Record<string, string>)[ownerId] ?? ownerGuide.asOf}T00:00:00.000Z`, photoUsed: false };
  }
  const scores = dataset.scores[designId];
  if (!scores || !dataset.generatedAt) return null;
  return { ...scores, model: dataset.model, generatedAt: dataset.generatedAt };
}
