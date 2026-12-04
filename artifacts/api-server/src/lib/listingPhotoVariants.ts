import type { File } from "@google-cloud/storage";
import sharp from "sharp";

const THUMBNAIL_DIRECTORY = "listing-thumbnails/";
const THUMBNAIL_MARKER = "listing-photos/";
const THUMBNAIL_WIDTH = 720;
const THUMBNAIL_HEIGHT = 720;
const pendingThumbnails = new Map<string, Promise<File>>();

export async function renderListingThumbnail(image: Buffer) {
  return sharp(image, { limitInputPixels: 40_000_000 })
    .rotate()
    .resize({
      width: THUMBNAIL_WIDTH,
      height: THUMBNAIL_HEIGHT,
      fit: "inside",
      withoutEnlargement: true,
    })
    .webp({ quality: 76, effort: 3 })
    .toBuffer();
}

function thumbnailFileFor(original: File) {
  const markerAt = original.name.lastIndexOf(THUMBNAIL_MARKER);
  if (markerAt < 0) throw new Error("Listing photo is outside the listing photo directory.");
  const photoName = original.name.slice(markerAt + THUMBNAIL_MARKER.length);
  const directoryPrefix = original.name.slice(0, markerAt);
  return original.bucket.file(`${directoryPrefix}${THUMBNAIL_DIRECTORY}${photoName}.webp`);
}

export function getOrCreateListingThumbnail(original: File): Promise<File> {
  const existing = pendingThumbnails.get(original.name);
  if (existing) return existing;

  const operation = (async () => {
    const thumbnail = thumbnailFileFor(original);
    const [exists] = await thumbnail.exists();
    if (exists) return thumbnail;

    const [image] = await original.download();
    const optimized = await renderListingThumbnail(image);
    await thumbnail.save(optimized, {
      resumable: false,
      metadata: {
        contentType: "image/webp",
        cacheControl: "private, max-age=3600",
      },
    });
    return thumbnail;
  })();

  pendingThumbnails.set(original.name, operation);
  return operation.finally(() => {
    if (pendingThumbnails.get(original.name) === operation) {
      pendingThumbnails.delete(original.name);
    }
  });
}
