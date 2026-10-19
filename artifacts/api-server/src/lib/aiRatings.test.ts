import assert from "node:assert/strict";
import { test } from "node:test";
import dataset from "../data/ai-ratings.json" with { type: "json" };
import { getAiRatingsForDesign } from "./aiRatings";

const ratingKeys = [
  "designAppeal",
  "overallAssessment",
  "rarityLimitedProduction",
  "interactiveFeatures",
  "collectorValuePotential",
  "overallRating",
] as const;

test("AI ratings cover every grouped catalog design with valid 1–5 scores", () => {
  assert.equal(Object.keys(dataset.scores).length, 268);
  assert.equal(dataset.model, "gpt-5.4-mini");
  assert.ok(Number.isFinite(Date.parse(dataset.generatedAt)));

  for (const [designId, scores] of Object.entries(dataset.scores)) {
    assert.ok(designId.length > 0);
    for (const key of ratingKeys) {
      assert.ok(Number.isInteger(scores[key]), `${designId}.${key} must be an integer`);
      assert.ok(scores[key] >= 1 && scores[key] <= 5, `${designId}.${key} must be between 1 and 5`);
    }
    assert.equal(typeof scores.photoUsed, "boolean");
    assert.ok(getAiRatingsForDesign(designId));
  }
});

test("unknown designs are explicitly unscored", () => {
  assert.equal(getAiRatingsForDesign("unknown-design"), null);
});
