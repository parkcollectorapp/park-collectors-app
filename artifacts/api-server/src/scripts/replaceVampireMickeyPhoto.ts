import { readFile } from "node:fs/promises";
import sharp from "sharp";
import { eq, inArray } from "drizzle-orm";
import { bucketsTable, db, pool } from "@workspace/db";
import { ObjectStorageService, objectStorageClient } from "../lib/objectStorage";

const SOURCE_FILE = new URL(
  "../../../../attached_assets/Screenshot_20261208_172919_Chrome_1796769025820.jpg",
  import.meta.url,
);
const PHOTO_NAME = "vampire-mickey-2015-2016-owner-corrected.jpg";
const PHOTO_URL = `/api/storage/public-objects/bucket-photos/${PHOTO_NAME}`;
const RELEASE_IDS = ["38", "50", "51"];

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
  const correctedPhoto = await sharp(source)
    .rotate()
    .extract({ left: 120, top: 830, width: 1200, height: 1796 })
    .jpeg({ quality: 88, mozjpeg: true })
    .toBuffer();

  const storageService = new ObjectStorageService();
  const [searchPath] = storageService.getPublicObjectSearchPaths();
  if (!searchPath) throw new Error("No public object storage path is configured.");
  const { bucketName, prefix } = getStorageLocation(searchPath);

  const photoFile = objectStorageClient
    .bucket(bucketName)
    .file(`${prefix}/${PHOTO_NAME}`);
  await photoFile.save(correctedPhoto, {
      resumable: false,
      metadata: { contentType: "image/jpeg", cacheControl: "public, max-age=86400" },
    });
  const [photoExists] = await photoFile.exists();
  if (!photoExists) throw new Error("Corrected photo was not found in public storage.");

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
    throw new Error("Vampire Mickey photo update did not save for all three releases.");
  }

  console.log(
    `Saved the corrected photo for releases ${saved.map((row) => row.id).join(", ")}.`,
  );
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : "Photo update failed.");
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
