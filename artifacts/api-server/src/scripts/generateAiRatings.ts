import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { batchProcess } from "@workspace/integrations-openai-ai-server/batch";
import { openai } from "@workspace/integrations-openai-ai-server";
import { bucketsTable, db, pool } from "@workspace/db";
import { ObjectStorageService } from "../lib/objectStorage";
import { loadCatalogDesigns } from "../lib/catalogDesignStore";
import type { AiRatingValues } from "../lib/aiRatings";

const MODEL = "gpt-5.4-mini";
const OUTPUT_URL = new URL("../data/ai-ratings.json", import.meta.url);
const OUTPUT_PATH = fileURLToPath(OUTPUT_URL);
const STORAGE_PREFIX = "/api/storage/public-objects/";

type RatingInput = {
  id: string;
  name: string;
  year: number;
  notes: string;
  characters: string[];
  seasons: string[];
  festivals: string[];
  releases: Array<{
    year: number;
    releaseDate: string | null;
    destination: string;
    park: string;
    notes: string;
  }>;
  imageUrl: string | null;
};

type Dataset = {
  model: string;
  generatedAt: string;
  scores: Record<string, AiRatingValues>;
};

const ratingKeys = [
  "designAppeal",
  "overallAssessment",
  "rarityLimitedProduction",
  "interactiveFeatures",
  "collectorValuePotential",
  "overallRating",
] as const;

type GeneratedScores = Omit<AiRatingValues, "photoUsed">;

function validateScores(value: unknown): GeneratedScores {
  if (!value || typeof value !== "object") throw new Error("Model returned a non-object rating.");
  const candidate = value as Record<string, unknown>;
  const scores = Object.fromEntries(ratingKeys.map((key) => [key, candidate[key]]));
  for (const key of ratingKeys) {
    const score = scores[key];
    if (!Number.isInteger(score) || typeof score !== "number" || score < 1 || score > 5) {
      throw new Error(`Model returned an invalid ${key} score.`);
    }
  }
  return Object.fromEntries(ratingKeys.map((key) => [key, scores[key]])) as GeneratedScores;
}

async function readExisting(): Promise<Dataset> {
  try {
    const parsed = JSON.parse(await readFile(OUTPUT_PATH, "utf8")) as Partial<Dataset>;
    return {
      model: MODEL,
      generatedAt: typeof parsed.generatedAt === "string" ? parsed.generatedAt : "",
      scores: parsed.scores && typeof parsed.scores === "object" ? parsed.scores : {},
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return { model: MODEL, generatedAt: "", scores: {} };
    }
    throw error;
  }
}

async function save(dataset: Dataset) {
  await mkdir(dirname(OUTPUT_PATH), { recursive: true });
  await writeFile(OUTPUT_PATH, `${JSON.stringify(dataset, null, 2)}\n`, "utf8");
}

async function getPhotoDataUrl(storage: ObjectStorageService, imageUrl: string | null) {
  if (!imageUrl?.startsWith(STORAGE_PREFIX)) return null;
  const path = imageUrl.slice(STORAGE_PREFIX.length);
  const file = await storage.searchPublicObject(path);
  if (!file) {
    console.warn(`Photo not found for catalog image path: ${path}`);
    return null;
  }
  const [[metadata], [bytes]] = await Promise.all([file.getMetadata(), file.download()]);
  const contentType = typeof metadata.contentType === "string"
    ? metadata.contentType
    : path.toLowerCase().endsWith(".webp") ? "image/webp" : "image/jpeg";
  return `data:${contentType};base64,${bytes.toString("base64")}`;
}

function ratingPrompt(item: RatingInput, photoUsed: boolean) {
  return [
    "Rate this exact popcorn-bucket design for collector reference. Return only a JSON object with these six integer values from 1 to 5:",
    "designAppeal, overallAssessment, rarityLimitedProduction, interactiveFeatures, collectorValuePotential, overallRating.",
    "Use 1=low, 3=average or unknown, 5=exceptional. Do not change the supplied name or invent catalog facts.",
    "Design Appeal: judge the provided photo when available; otherwise use only the name and supplied notes, staying conservative.",
    "Overall Assessment: holistic design impression from supplied evidence.",
    "Rarity & Limited Production: use only explicit evidence in the supplied notes/releases of limited, exclusive, or special production. If not documented, score exactly 3; never infer rarity from age or park.",
    "Interactive Features: score only features supported by the photo or supplied notes (light, sound, movement, interaction). If unclear, score exactly 3.",
    "Collector Value Potential is not a price forecast: assess collector interest only from documented distinctiveness, exclusivity, or commemorative context; if evidence is limited, score exactly 3.",
    "Overall Rating: holistic 1–5 summary of the design, not a financial value.",
    `Photo supplied: ${photoUsed ? "yes" : "no"}.`,
    `Catalog evidence: ${JSON.stringify(item)}`,
  ].join("\n");
}

async function main() {
  if (process.argv.includes("--help") || process.argv.includes("-h")) {
    console.log("Usage: pnpm --filter @workspace/api-server run generate-ai-ratings [--force]");
    console.log("Generates and stores 1–5 AI reference scores for every grouped catalog design. --force regenerates existing scores.");
    return;
  }
  const force = process.argv.includes("--force");
  const storage = new ObjectStorageService();
  const [records, memberships] = await Promise.all([
    db.select().from(bucketsTable),
    loadCatalogDesigns(),
  ]);
  const designs = memberships.groupCatalogRecords(records);
  if (!designs.length) throw new Error("No catalog designs found; refusing to generate empty ratings.");

  const validIds = new Set(designs.map((design) => design.id));
  const existing = await readExisting();
  for (const id of Object.keys(existing.scores)) {
    if (!validIds.has(id)) delete existing.scores[id];
  }
  if (force) existing.scores = {};

  const inputs: RatingInput[] = designs.map((design) => ({
    id: design.id,
    name: design.name,
    year: design.year,
    notes: design.notes,
    characters: design.characters,
    seasons: design.seasons,
    festivals: design.festivals,
    releases: design.releases.map((release) => ({
      year: release.year,
      releaseDate: release.releaseDate,
      destination: release.destination,
      park: release.park,
      notes: release.notes,
    })),
    imageUrl: design.imageUrl,
  }));
  const missing = inputs.filter((item) => !existing.scores[item.id]);
  if (!missing.length && existing.generatedAt) {
    console.log(`Already have AI ratings for all ${designs.length} catalog designs. Use --force to regenerate.`);
    return;
  }

  console.log(`Generating ratings for ${missing.length} of ${designs.length} grouped designs with ${MODEL}.`);
  let processedSinceSave = 0;
  let saveChain = Promise.resolve();
  await batchProcess(
    missing,
    async (item) => {
      const photo = await getPhotoDataUrl(storage, item.imageUrl);
      const userContent = [
        { type: "text" as const, text: ratingPrompt(item, Boolean(photo)) },
        ...(photo ? [{
          type: "image_url" as const,
          image_url: { url: photo, detail: "low" as const },
        }] : []),
      ];
      const response = await openai.chat.completions.create({
        model: MODEL,
        max_completion_tokens: 8192,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: "You provide cautious, evidence-limited collector reference scores. Never make up release or rarity facts." },
          { role: "user", content: userContent },
        ],
      });
      const content = response.choices[0]?.message.content;
      if (!content) throw new Error(`No rating returned for design ${item.id}.`);
      const validated = validateScores(JSON.parse(content));
      existing.scores[item.id] = { ...validated, photoUsed: Boolean(photo) };
      processedSinceSave += 1;
      if (processedSinceSave % 10 === 0 || Object.keys(existing.scores).length === designs.length) {
        existing.model = MODEL;
        existing.generatedAt = new Date().toISOString();
        saveChain = saveChain.then(() => save(existing));
        await saveChain;
      }
      return item.id;
    },
    {
      concurrency: 2,
      retries: 5,
      minTimeout: 2000,
      maxTimeout: 30000,
      onProgress: (completed, total, item) => {
        if (completed % 10 === 0 || completed === total) {
          console.log(`Rated ${completed}/${total} missing designs; latest ${String((item as RatingInput).id)}.`);
        }
      },
    },
  );

  if (Object.keys(existing.scores).length !== designs.length) {
    throw new Error(`Expected ${designs.length} scores, found ${Object.keys(existing.scores).length}.`);
  }
  existing.model = MODEL;
  existing.generatedAt = new Date().toISOString();
  await saveChain;
  await save(existing);
  const photoCount = Object.values(existing.scores).filter((score) => score.photoUsed).length;
  console.log(`Saved ${Object.keys(existing.scores).length} design ratings; ${photoCount} used catalog photos.`);
}

main()
  .catch((error) => {
    console.error("AI rating generation failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
