import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { bucketsTable, db, pool } from "@workspace/db";
import { ObjectStorageService, objectStorageClient } from "../lib/objectStorage";

const EXPECTED_PHOTO_COUNT = 99;
const SOURCE_DIR = process.env.PHOTO_SOURCE_DIR ?? "/tmp/missing_bucket_photos_99";
const MANIFEST_PATH = process.env.PHOTO_MANIFEST_PATH ?? "/tmp/missing_bucket_manifest.json";
const PUBLIC_ASSET_PATH = "bucket-photos";
const IMAGE_URL_PREFIX = `/api/storage/public-objects/${PUBLIC_ASSET_PATH}`;
const UPLOAD_CONCURRENCY = 8;

type ManifestEntry = {
  id: number;
  file: string;
  status: string;
  source_name: string;
};

function getStorageLocation(searchPath: string) {
  const segments = searchPath.split("/").filter(Boolean);
  const [bucketName, ...prefixSegments] = segments;
  if (!bucketName) throw new Error("Invalid public object storage path.");
  return {
    bucketName,
    prefix: [...prefixSegments, PUBLIC_ASSET_PATH].filter(Boolean).join("/"),
  };
}

async function main() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("This one-time importer must be run against the development database.");
  }

  const [directoryEntries, manifestText] = await Promise.all([
    readdir(SOURCE_DIR, { withFileTypes: true }),
    readFile(MANIFEST_PATH, "utf8"),
  ]);
  const photoFiles = directoryEntries
    .filter((entry) => entry.isFile() && /^\d+\.jpg$/i.test(entry.name))
    .map((entry) => ({
      id: entry.name.replace(/\.jpg$/i, ""),
      name: entry.name,
      path: join(SOURCE_DIR, entry.name),
    }));

  if (photoFiles.length !== EXPECTED_PHOTO_COUNT) {
    throw new Error(
      `Expected ${EXPECTED_PHOTO_COUNT} ID-named photos, found ${photoFiles.length}.`,
    );
  }
  if (new Set(photoFiles.map((photo) => photo.id)).size !== photoFiles.length) {
    throw new Error("Photo archive contains duplicate bucket IDs.");
  }

  const manifest = JSON.parse(manifestText) as ManifestEntry[];
  const manifestByFile = new Map(manifest.map((entry) => [entry.file, entry]));
  for (const photo of photoFiles) {
    const credit = manifestByFile.get(photo.name);
    if (
      !credit ||
      credit.id !== Number(photo.id) ||
      credit.status !== "found" ||
      !credit.source_name
    ) {
      throw new Error(`Photo ${photo.name} has no matching verified manifest credit.`);
    }
  }

  const photoIds = photoFiles.map((photo) => photo.id);
  const existingBuckets = await db
    .select({ id: bucketsTable.id, imageUrl: bucketsTable.imageUrl })
    .from(bucketsTable);
  const bucketIds = new Set(existingBuckets.map((bucket) => bucket.id));
  const missingBucketIds = photoIds.filter((id) => !bucketIds.has(id));
  if (missingBucketIds.length) {
    throw new Error(
      `Photos reference ${missingBucketIds.length} bucket ID(s) not present in the catalog: ${missingBucketIds.join(", ")}.`,
    );
  }

  const storageService = new ObjectStorageService();
  const searchPaths = storageService.getPublicObjectSearchPaths();
  if (!searchPaths.length) throw new Error("No public object storage path is configured.");
  const { bucketName, prefix } = getStorageLocation(searchPaths[0]);
  const storageBucket = objectStorageClient.bucket(bucketName);

  for (let offset = 0; offset < photoFiles.length; offset += UPLOAD_CONCURRENCY) {
    const batch = photoFiles.slice(offset, offset + UPLOAD_CONCURRENCY);
    await Promise.all(
      batch.map(async (photo) => {
        const contents = await readFile(photo.path);
        if (
          contents.length < 3 ||
          contents[0] !== 0xff ||
          contents[1] !== 0xd8 ||
          contents[2] !== 0xff
        ) {
          throw new Error(`Photo ${photo.name} is not a valid JPEG.`);
        }
        await storageBucket.file(`${prefix}/${photo.name}`).save(contents, {
          resumable: false,
          metadata: {
            contentType: "image/jpeg",
            cacheControl: "public, max-age=86400",
          },
        });
      }),
    );
  }

  const linkedBefore = existingBuckets.filter((bucket) => bucket.imageUrl).length;
  const alreadyLinkedIds = new Set(
    existingBuckets.filter((bucket) => bucket.imageUrl).map((bucket) => bucket.id),
  );
  await db.transaction(async (tx) => {
    for (const photo of photoFiles) {
      await tx
        .update(bucketsTable)
        .set({ imageUrl: `${IMAGE_URL_PREFIX}/${photo.name}` })
        .where(eq(bucketsTable.id, photo.id));
    }
  });

  const rows = await db
    .select({ id: bucketsTable.id, imageUrl: bucketsTable.imageUrl })
    .from(bucketsTable);
  const withPhotos = rows.filter((row) => row.imageUrl);
  const addedLinks = photoFiles.filter((photo) => !alreadyLinkedIds.has(photo.id)).length;
  if (withPhotos.length !== linkedBefore + addedLinks) {
    throw new Error(
      `Photo URL count verification failed: expected ${linkedBefore + addedLinks}, found ${withPhotos.length}.`,
    );
  }

  for (const photo of photoFiles) {
    const expectedUrl = `${IMAGE_URL_PREFIX}/${photo.name}`;
    const saved = rows.find((row) => row.id === photo.id);
    if (saved?.imageUrl !== expectedUrl) {
      throw new Error(`Photo URL verification failed for bucket ${photo.id}.`);
    }
    const [exists] = await storageBucket.file(`${prefix}/${photo.name}`).exists();
    if (!exists) throw new Error(`Uploaded photo object is missing for bucket ${photo.id}.`);
  }

  const unmatchedIds = photoFiles.filter((photo) => !bucketIds.has(photo.id)).map((photo) => photo.id);
  process.stdout.write(
    JSON.stringify({
      importedPhotoFiles: photoFiles.length,
      newlyLinkedBuckets: addedLinks,
      bucketsWithPhotoUrls: withPhotos.length,
      totalBuckets: rows.length,
      unmatchedIds,
    }) + "\n",
  );
}

main()
  .catch((error: unknown) => {
    process.stderr.write(
      `${error instanceof Error ? error.message : "Missing bucket photo import failed."}\n`,
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
