import aiRatingData from "../data/ai-ratings.json" with { type: "json" };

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

export function getAiRatingsForDesign(designId: string) {
  const scores = dataset.scores[designId];
  if (!scores || !dataset.generatedAt) return null;
  return { ...scores, model: dataset.model, generatedAt: dataset.generatedAt };
}
