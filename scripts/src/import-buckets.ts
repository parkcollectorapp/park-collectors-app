import { readFile } from "node:fs/promises";
import {
  bucketsTable,
  db,
  pool,
} from "@workspace/db";
import { sql } from "drizzle-orm";

const CATALOG_URL =
  "https://muse.ai/files/1359705027228194/27935841446091673/zk7p3797luzcc4twoy5xjn38/buckets.json";
const EXPECTED_RECORD_COUNT = 366;
const EXPECTED_OWNED_COUNT = 36;
const BATCH_SIZE = 100;
// Explicit owner corrections take precedence over the original catalog source.
const OWNER_NAME_CORRECTIONS: Record<string, string> = {
  "24": "Haunted Mansion Hatbox Ghost Mickey",
  "28": "Haunted Mansion Hatbox Ghost Mickey",
};

const EXPECTED_KEYS = [
  "id",
  "name",
  "year",
  "releaseDate",
  "datePrecision",
  "destination",
  "park",
  "notes",
  "verification",
  "characters",
  "seasons",
  "festivals",
  "owned",
].sort();

interface CatalogRecord {
  id: number;
  name: string;
  year: number;
  releaseDate: string | null;
  datePrecision: string;
  destination: string;
  park: string;
  notes: string;
  verification: string | null;
  characters: string[];
  seasons: string[];
  festivals: string[];
  owned: boolean;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function normalizeReleaseDate(value: string | null): string | null {
  if (value === null) return null;
  const date = value.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error(`Invalid release date: ${value}`);
  }
  const parsed = new Date(`${date}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    throw new Error(`Invalid release date: ${value}`);
  }
  return date;
}

function validateCatalog(input: unknown): CatalogRecord[] {
  if (!Array.isArray(input)) throw new Error("Catalog JSON must be an array.");
  if (input.length !== EXPECTED_RECORD_COUNT) {
    throw new Error(
      `Expected ${EXPECTED_RECORD_COUNT} catalog records, received ${input.length}.`,
    );
  }

  const ids = new Set<number>();
  const records = input.map((item, index): CatalogRecord => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      throw new Error(`Catalog record ${index + 1} is not an object.`);
    }
    const record = item as Record<string, unknown>;
    const keys = Object.keys(record).sort();
    if (JSON.stringify(keys) !== JSON.stringify(EXPECTED_KEYS)) {
      throw new Error(
        `Catalog record ${index + 1} has unexpected or missing fields: ${keys.join(", ")}`,
      );
    }
    if (!Number.isInteger(record.id) || typeof record.id !== "number") {
      throw new Error(`Catalog record ${index + 1} has an invalid id.`);
    }
    if (ids.has(record.id)) throw new Error(`Duplicate catalog id ${record.id}.`);
    ids.add(record.id);

    for (const key of ["name", "datePrecision", "destination", "park", "notes"]) {
      if (typeof record[key] !== "string") {
        throw new Error(`Catalog record ${record.id} has an invalid ${key}.`);
      }
    }
    if (!Number.isInteger(record.year)) {
      throw new Error(`Catalog record ${record.id} has an invalid year.`);
    }
    if (record.releaseDate !== null && typeof record.releaseDate !== "string") {
      throw new Error(`Catalog record ${record.id} has an invalid releaseDate.`);
    }
    if (record.verification !== null && typeof record.verification !== "string") {
      throw new Error(`Catalog record ${record.id} has an invalid verification.`);
    }
    if (
      !isStringArray(record.characters) ||
      !isStringArray(record.seasons) ||
      !isStringArray(record.festivals)
    ) {
      throw new Error(`Catalog record ${record.id} has an invalid tag array.`);
    }
    if (typeof record.owned !== "boolean") {
      throw new Error(`Catalog record ${record.id} has an invalid owned value.`);
    }
    normalizeReleaseDate(record.releaseDate);

    return record as unknown as CatalogRecord;
  });

  const ownedCount = records.filter((record) => record.owned).length;
  if (ownedCount !== EXPECTED_OWNED_COUNT) {
    throw new Error(
      `Expected ${EXPECTED_OWNED_COUNT} owner-owned records, received ${ownedCount}.`,
    );
  }
  return records;
}

function toBucketValues(record: CatalogRecord) {
  return {
    id: String(record.id),
    name: OWNER_NAME_CORRECTIONS[String(record.id)] ?? record.name,
    year: record.year,
    releaseDate: normalizeReleaseDate(record.releaseDate),
    datePrecision: record.datePrecision,
    destination: record.destination,
    park: record.park,
    notes: record.notes,
    verification: record.verification,
    characters: record.characters,
    seasons: record.seasons,
    festivals: record.festivals,
    owned: record.owned,
  };
}

async function fetchCatalogSource(): Promise<unknown> {
  let response: Response | undefined;
  try {
    response = await fetch(CATALOG_URL);
  } catch {
    // Use the saved byte-for-byte source snapshot if the expiring URL is offline.
  }
  if (response?.ok) return response.json();

  const reason = response ? `HTTP ${response.status}` : "network error";
  console.warn(
    `Catalog URL unavailable (${reason}); using the saved source snapshot.`,
  );
  const snapshot = await readFile(new URL("./data/buckets.json", import.meta.url), "utf8");
  return JSON.parse(snapshot) as unknown;
}

async function importCatalog(): Promise<void> {
  const records = validateCatalog(await fetchCatalogSource());
  const values = records.map(toBucketValues);
  const sourceIds = new Set(values.map((record) => record.id));
  const existing = await db
    .select({ id: bucketsTable.id })
    .from(bucketsTable);
  const unrelatedIds = existing
    .map((row) => row.id)
    .filter((id) => !sourceIds.has(id));
  if (unrelatedIds.length) {
    throw new Error(
      `Import stopped to preserve ${unrelatedIds.length} database bucket(s) not present in the supplied catalog.`,
    );
  }

  await db.transaction(async (tx) => {
    for (let offset = 0; offset < values.length; offset += BATCH_SIZE) {
      const batch = values.slice(offset, offset + BATCH_SIZE);
      await tx
        .insert(bucketsTable)
        .values(batch)
        .onConflictDoUpdate({
          target: bucketsTable.id,
          set: {
            name: sql`excluded.name`,
            year: sql`excluded.year`,
            releaseDate: sql`excluded.release_date`,
            datePrecision: sql`excluded.date_precision`,
            destination: sql`excluded.destination`,
            park: sql`excluded.park`,
            notes: sql`excluded.notes`,
            verification: sql`excluded.verification`,
            characters: sql`excluded.characters`,
            seasons: sql`excluded.seasons`,
            festivals: sql`excluded.festivals`,
            owned: sql`excluded.owned`,
          },
        });
    }
  });

  const saved = await db.select().from(bucketsTable);
  if (saved.length !== EXPECTED_RECORD_COUNT) {
    throw new Error(
      `Import verification failed: expected ${EXPECTED_RECORD_COUNT} rows, found ${saved.length}.`,
    );
  }

  const savedById = new Map(saved.map((row) => [row.id, row]));
  for (const expected of values) {
    const actual = savedById.get(expected.id);
    if (!actual) throw new Error(`Import verification failed for id ${expected.id}.`);
    if (
      actual.name !== expected.name ||
      actual.year !== expected.year ||
      actual.releaseDate !== expected.releaseDate ||
      actual.datePrecision !== expected.datePrecision ||
      actual.destination !== expected.destination ||
      actual.park !== expected.park ||
      actual.notes !== expected.notes ||
      actual.verification !== expected.verification ||
      actual.owned !== expected.owned ||
      JSON.stringify(actual.characters) !== JSON.stringify(expected.characters) ||
      JSON.stringify(actual.seasons) !== JSON.stringify(expected.seasons) ||
      JSON.stringify(actual.festivals) !== JSON.stringify(expected.festivals)
    ) {
      throw new Error(`Import verification failed for id ${expected.id}.`);
    }
  }

  const ownedCount = saved.filter((record) => record.owned).length;
  if (ownedCount !== EXPECTED_OWNED_COUNT) {
    throw new Error(
      `Owned-value verification failed: expected ${EXPECTED_OWNED_COUNT}, found ${ownedCount}.`,
    );
  }
  console.log(
    `Imported and verified ${saved.length} buckets; ${ownedCount} preserve owned=true.`,
  );
}

importCatalog()
  .catch((error: unknown) => {
    console.error(
      error instanceof Error ? error.message : "Catalog import failed.",
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
