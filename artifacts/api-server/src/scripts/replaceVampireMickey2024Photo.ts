import { readFile } from "node:fs/promises";
import sharp from "sharp";
import { inArray } from "drizzle-orm";
import { bucketsTable, db, pool } from "@workspace/db";
import { ObjectStorageService, objectStorageClient } from "../lib/objectStorage";

const SOURCE_FILE = new URL(
  "../../../../attached_assets/Screenshot_20261209_003242_eBay~2_1796794412202.jpg",
  import.meta.url,
);
const PHOTO_NAME = "vampire-mickey-2024-owner-provided.jpg";
const PHOTO_URL = `/api/storage/public-objects/bucket-photos/${PHOTO_NAME}`;
const RELEASE_IDS = [
  "vampire-mickey-pumpkin-2024-disneyland",
  "vampire-mickey-pumpkin-2024-wdw",
];

function getStorageLocation(searchPath: string) {
  const [bucketName, ...prefixSegments] = searchPath.split("/").filter(Boolean);
  if (!bucketName) throw new Error("Invalid public object storage path.");
  return {
    bucketName,
    prefix: [...prefixSegments, "bucket-photos"].filter(Boolean).join("/"),
  };
}

async function main() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("This photo update is restricted to the development database.");
  }

  const source = await readFile(SOURCE_FILE);
  const photo = await sharp(source)
    .rotate()
    .extract({ left: 25, top: 48, width: 530, height: 976 })
    .resize({ width: 900 })
    .jpeg({ quality: 88, mozjpeg: true })
    .toBuffer();

  const storageService = new ObjectStorageService();
  const [searchPath] = storageService.getPublicObjectSearchPaths();
  if (!searchPath) throw new Error("No public object storage path is configured.");
  const { bucketName, prefix } = getStorageLocation(searchPath);

  const photoFile = objectStorageClient
    .bucket(bucketName)
    .file(`${prefix}/${PHOTO_NAME}`);
  await photoFile.save(photo, {
    resumable: false,
    metadata: { contentType: "image/jpeg", cacheControl: "public, max-age=86400" },
  });
  const [photoExists] = await photoFile.exists();
  if (!photoExists) throw new Error("The 2024 Vampire Mickey photo was not found in public storage.");

  await db
    .update(bucketsTable)
    .set({ imageUrl: PHOTO_URL })
    .where(inArray(bucketsTable.id, RELEASE_IDS));

  const saved = await db
    .select({ id: bucketsTable.id, imageUrl: bucketsTable.imageUrl })
    .from(bucketsTable)
    .where(inArray(bucketsTable.id, RELEASE_IDS));
  if (
    saved.length !== RELEASE_IDS.length ||
    saved.some((row) => row.imageUrl !== PHOTO_URL)
  ) {
    throw new Error("The 2024 Vampire Mickey photo update did not save for both park releases.");
  }

  console.log(`Saved the 2024 Vampire Mickey photo for ${saved.map((row) => row.id).join(", ")}.`);
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : "The photo update failed.");
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
