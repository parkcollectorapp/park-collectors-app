import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { bucketsTable, db, pool } from "@workspace/db";
import { ObjectStorageService, objectStorageClient } from "../lib/objectStorage";

const EXPECTED_PHOTO_COUNT = 253;
// Owner-supplied corrections take precedence over ID-named archive photos.
// Owner-confirmed photo mappings also cover shared designs released at multiple parks.
const PHOTO_OVERRIDES: Record<string, string | null> = {
  "2": "/api/storage/public-objects/bucket-photos/3-9a5d7211f31c.webp",
  "3": "/api/storage/public-objects/bucket-photos/3-9a5d7211f31c.webp",
  "4": "/api/storage/public-objects/bucket-photos/4-aec60d86510a.jpg",
  "6": "/api/storage/public-objects/bucket-photos/3-9a5d7211f31c.webp",
  "7": "/api/storage/public-objects/bucket-photos/4-aec60d86510a.jpg",
  "8": "/api/storage/public-objects/bucket-photos/4-aec60d86510a.jpg",
  "10": "/api/storage/public-objects/bucket-photos/3-9a5d7211f31c.webp",
  "24": "/api/storage/public-objects/bucket-photos/24.jpg",
  "28": "/api/storage/public-objects/bucket-photos/24.jpg",
  "164": "/api/storage/public-objects/bucket-photos/164-a329edc86804.webp",
};
const SOURCE_DIR = process.env.PHOTO_SOURCE_DIR ?? "/tmp/bucket-photos";
const PUBLIC_ASSET_PATH = "bucket-photos";
const IMAGE_URL_PREFIX = `/api/storage/public-objects/${PUBLIC_ASSET_PATH}`;
const UPLOAD_CONCURRENCY = 8;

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
  const directoryEntries = await readdir(SOURCE_DIR, { withFileTypes: true });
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
  const approvedPhotoFiles = photoFiles.filter(
    (photo) => !Object.hasOwn(PHOTO_OVERRIDES, photo.id),
  );

  const existingBuckets = await db
    .select({ id: bucketsTable.id })
    .from(bucketsTable);
  const bucketIds = new Set(existingBuckets.map((bucket) => bucket.id));
  const missingBucketIds = photoFiles
    .map((photo) => photo.id)
    .filter((id) => !bucketIds.has(id));
  if (missingBucketIds.length) {
    throw new Error(
      `Photos reference ${missingBucketIds.length} bucket ID(s) not present in the catalog.`,
    );
  }

  const storageService = new ObjectStorageService();
  const searchPaths = storageService.getPublicObjectSearchPaths();
  if (!searchPaths.length) throw new Error("No public object storage path is configured.");
  const { bucketName, prefix } = getStorageLocation(searchPaths[0]);
  const storageBucket = objectStorageClient.bucket(bucketName);

  for (let offset = 0; offset < approvedPhotoFiles.length; offset += UPLOAD_CONCURRENCY) {
    const batch = approvedPhotoFiles.slice(offset, offset + UPLOAD_CONCURRENCY);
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
        await storageBucket
          .file(`${prefix}/${photo.name}`)
          .save(contents, {
            resumable: false,
            metadata: {
              contentType: "image/jpeg",
              cacheControl: "public, max-age=86400",
            },
          });
      }),
    );
  }

  await db.transaction(async (tx) => {
    for (const [id, imageUrl] of Object.entries(PHOTO_OVERRIDES)) {
      await tx
        .update(bucketsTable)
        .set({ imageUrl })
        .where(eq(bucketsTable.id, id));
    }
    for (const photo of approvedPhotoFiles) {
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
  const expectedLinkedCount = approvedPhotoFiles.length +
    Object.values(PHOTO_OVERRIDES).filter(Boolean).length;
  if (rows.length !== 366 || withPhotos.length !== expectedLinkedCount) {
    throw new Error(
      `Photo URL verification failed: catalog has ${rows.length} rows and ${withPhotos.length} photo URLs.`,
    );
  }
  for (const photo of approvedPhotoFiles) {
    const saved = rows.find((row) => row.id === photo.id);
    if (saved?.imageUrl !== `${IMAGE_URL_PREFIX}/${photo.name}`) {
      throw new Error(`Photo URL verification failed for bucket ${photo.id}.`);
    }
  }
  for (const [id, imageUrl] of Object.entries(PHOTO_OVERRIDES)) {
    if (rows.find((row) => row.id === id)?.imageUrl !== imageUrl) {
      throw new Error(`Owner photo override was not preserved for bucket ${id}.`);
    }
  }

  console.log(
    `Uploaded ${approvedPhotoFiles.length} bucket photos; ${rows.length - withPhotos.length} buckets remain on placeholders.`,
  );
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : "Photo import failed.");
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
