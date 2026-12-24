import assert from "node:assert/strict";
import { test } from "node:test";
import dataset from "../data/ai-ratings.json" with { type: "json" };
import { getAiRatingsForDesign } from "./aiRatings";
import ownerGuide from "../data/ownerCollectorGuide.json";

const ratingKeys = [
  "designAppeal",
  "overallAssessment",
  "rarityLimitedProduction",
  "interactiveFeatures",
  "collectorValuePotential",
  "overallRating",
] as const;

test("generated AI rating entries have valid 1–5 scores", () => {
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

test("the Harvey bucket remains unscored until a photo or more design evidence is available", () => {
  assert.equal(getAiRatingsForDesign("us-dollywood-harvey-boo-bash-pumpkin-bucket-2026"), null);
});

test("owner guide overrides only specified releases, including grouped design pages", () => {
  const droid = getAiRatingsForDesign("199", ["199", "208"]);
  assert.deepEqual(
    [droid?.designAppeal, droid?.overallAssessment, droid?.rarityLimitedProduction,
      droid?.interactiveFeatures, droid?.collectorValuePotential, droid?.overallRating],
    [5, 5, 4, 5, 4, 4.7],
  );
  const tin = getAiRatingsForDesign("219");
  assert.deepEqual(
    [tin?.designAppeal, tin?.overallAssessment, tin?.rarityLimitedProduction,
      tin?.interactiveFeatures, tin?.collectorValuePotential, tin?.overallRating],
    [5, 5, 3, 5, 4, 4.5],
  );
  const coach = getAiRatingsForDesign("190", ["190", "200"]);
  assert.equal(coach?.overallRating, 4.7);
  for (const key of ratingKeys.filter(key => key !== "overallRating"))
    assert.equal(coach?.[key], null);
  for (const [id, scores] of Object.entries(dataset.scores)) {
    if (Object.hasOwn(ownerGuide.ratings, id)) continue;
    const actual = getAiRatingsForDesign(id);
    for (const key of ratingKeys) assert.equal(actual?.[key], scores[key], `${id}.${key} changed`);
  }
});

test("release-specific guide scores preserve the earlier tin guide and decimal categories", () => {
  assert.equal(Object.keys(ownerGuide.ratings).length, 26);
  assert.equal(Object.keys(ownerGuide.marketValues).length, 23);
  assert.deepEqual(ownerGuide.marketValues["universal-japan-monster-hunter-airou"], {
    low: 20,
    high: 70,
    method: "Owner-supplied condition guide: Mint / New $50–70; Excellent $40–49; Very Good $30–39; Good $20–29; Fair under $20.",
  });
  assert.equal(getAiRatingsForDesign("219", ["219", "309"], "219")?.overallRating, 4.5);
  assert.equal(getAiRatingsForDesign("219", ["219", "309"], "309")?.overallRating, 4.9);
  assert.equal(getAiRatingsForDesign("219", ["219", "309"], "291")?.overallRating, 4.5);
  assert.equal(getAiRatingsForDesign("291")?.designAppeal, 4.5);
  assert.equal(getAiRatingsForDesign("291")?.rarityLimitedProduction, 3.5);
  assert.deepEqual(ownerGuide.marketValues["208"], {
    low: 55, high: 75,
    method: "Owner-supplied condition guide: Mint/New $55–75; Excellent $45–54; Very Good $36–44; Good $28–35; Fair under $28.",
  });
  assert.deepEqual(ownerGuide.marketValues["219"], {
    low: 50, high: 70,
    method: "Owner-supplied condition guide: Mint/New $50–70; Excellent $42–49; Very Good $34–41; Good $25–33; Fair under $25.",
  });
  assert.deepEqual(ownerGuide.marketValues["347"], {
    low: 40, high: 79,
    method: "Owner-supplied condition guide: Mint/New $79; Excellent $69; Very Good $59; Good $49; Fair under $40.",
    asOf: "2026-12-08",
  });
  for (const id of ["336", "337"]) {
    assert.deepEqual(ownerGuide.marketValues[id as keyof typeof ownerGuide.marketValues], {
      low: 19,
      high: 55,
      method: "Owner-supplied condition guide: Mint / New $40–55; Excellent $33–39; Very Good $26–32; Good $19–25; Fair under $19.",
      asOf: "2026-12-08",
    });
  }
  assert.equal(Object.hasOwn(ownerGuide.marketValues, "200"), false);
});

test("the 2024 Alien Pizza Planet Truck guide keeps its WDW score release-specific", () => {
  const truck = getAiRatingsForDesign("235", ["235", "246"]);
  assert.ok(truck && "source" in truck);
  assert.deepEqual(
    [truck.designAppeal, truck.overallAssessment, truck.rarityLimitedProduction,
      truck.interactiveFeatures, truck.collectorValuePotential, truck.overallRating],
    [5, 5, 4, 5, 5, 4.8],
  );
  assert.equal(truck.source, "Owner's collector guide data");
  assert.equal(truck.generatedAt, "2026-12-12T00:00:00.000Z");
  assert.equal(Object.hasOwn(ownerGuide.marketValues, "246"), false);
});

test("NightFlight uses the supplied owner-guide score with its own date", () => {
  const nightFlight = getAiRatingsForDesign("us-dollywood-nightflight-bioluminator-bucket-2026");
  assert.ok(nightFlight && "source" in nightFlight);
  assert.deepEqual(
    [nightFlight.designAppeal, nightFlight.overallAssessment, nightFlight.rarityLimitedProduction,
      nightFlight.interactiveFeatures, nightFlight.collectorValuePotential, nightFlight.overallRating],
    [5, 5, 4, 5, 4, 4.6],
  );
  assert.equal(nightFlight.source, "Owner's collector guide data");
  assert.equal(nightFlight.generatedAt, "2026-11-27T00:00:00.000Z");
});

test("Monster Hunter Airou uses the supplied collector score", () => {
  const airou = getAiRatingsForDesign("universal-japan-monster-hunter-airou");
  assert.ok(airou && "source" in airou);
  assert.deepEqual(
    [airou.designAppeal, airou.overallAssessment, airou.rarityLimitedProduction,
      airou.interactiveFeatures, airou.collectorValuePotential, airou.overallRating],
    [5, 5, 4, 5, 4, 4.6],
  );
  assert.equal(airou.source, "Owner's collector guide data");
  assert.equal(airou.generatedAt, "2026-12-14T00:00:00.000Z");
});

test("Doctor Doom Throne uses the supplied collector score and condition guide", () => {
  const doom = getAiRatingsForDesign("auto-buckets-4bdb64d74b812252f6dcc4a9");
  assert.ok(doom && "source" in doom);
  assert.deepEqual(
    [doom.designAppeal, doom.overallAssessment, doom.rarityLimitedProduction,
      doom.interactiveFeatures, doom.collectorValuePotential, doom.overallRating],
    [5, 5, 4, 5, 5, 4.8],
  );
  assert.equal(doom.source, "Owner's collector guide data");
  assert.equal(doom.generatedAt, "2026-12-24T00:00:00.000Z");
  assert.deepEqual(ownerGuide.marketValues["auto-buckets-4bdb64d74b812252f6dcc4a9"], {
    low: 30,
    high: 90,
    method: "Owner-supplied condition guide: Mint / New $65–90; Excellent $55–64; Very Good $45–54; Good $30–44; Fair under $30. Preliminary editorial estimates, not verified completed resale prices.",
    asOf: "2026-12-24",
  });
});

test("owner Gingerbread House scores are independent, provisional, and do not invent resale values", () => {
  const house = getAiRatingsForDesign("368");
  assert.ok(house && "source" in house);
  assert.equal(house.designAppeal, 5);
  assert.equal(house.overallAssessment, 5);
  assert.equal(house.rarityLimitedProduction, 4);
  assert.equal(house.interactiveFeatures, 5);
  assert.equal(house.collectorValuePotential, 4);
  assert.equal(house.overallRating, 4.8);
  assert.match(house.source, /provisional/);
  assert.equal(Object.hasOwn(ownerGuide.marketValues, "368"), false);
});

test("owner-supplied Holiday Train ratings include the provisional five-star overall score", () => {
  const train = getAiRatingsForDesign("367");
  assert.ok(train);
  for (const key of ratingKeys.filter(key => key !== "overallRating")) {
    assert.equal(train[key], 5);
  }
  assert.equal(train.overallRating, 5);
  assert.ok("source" in train);
  assert.equal(train.source, "Owner's collector guide data — Overall rating provisional");
  assert.equal(Object.hasOwn(ownerGuide.marketValues, "367"), false);
});

test("Figment uses the supplied provisional score without inventing interactive features or market prices", () => {
  const figment = getAiRatingsForDesign("369");
  assert.ok(figment);
  assert.equal(figment.overallRating, 4.8);
  assert.equal(figment.designAppeal, 5);
  assert.equal(figment.overallAssessment, 5);
  assert.equal(figment.rarityLimitedProduction, 4);
  assert.equal(figment.collectorValuePotential, 4);
  assert.equal(figment.interactiveFeatures, null);
  assert.match(figment.source, /provisional/);
  assert.equal(figment.generatedAt, "2026-11-12T00:00:00.000Z");
  assert.equal(Object.hasOwn(ownerGuide.marketValues, "369"), false);
});
