import type { File } from "@google-cloud/storage";
import sharp from "sharp";

// The API runs in a 512 MB container and sharp/libvips allocates outside
// the Node heap, so an unreined render can push the whole service over
// its memory limit. Keep libvips on a short leash: one thread per
// operation, a small operation cache, a sane input ceiling, and (via
// withRenderSlot below) only one render in flight at a time.
sharp.concurrency(1);
sharp.cache({ memory: 25, files: 0 });

const THUMBNAIL_DIRECTORY = "listing-thumbnails/";
const THUMBNAIL_MARKER = "listing-photos/";
const THUMBNAIL_WIDTH = 720;
const THUMBNAIL_HEIGHT = 720;
const pendingThumbnails = new Map<string, Promise<File>>();

let renderQueue: Promise<unknown> = Promise.resolve();

function withRenderSlot<T>(task: () => Promise<T>): Promise<T> {
  const run = renderQueue.then(task, task);
  renderQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

export async function renderListingThumbnail(image: Buffer) {
  return sharp(image, { limitInputPixels: 16_000_000 })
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

  const operation = withRenderSlot(async () => {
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
  });

  pendingThumbnails.set(original.name, operation);
  return operation.finally(() => {
    if (pendingThumbnails.get(original.name) === operation) {
      pendingThumbnails.delete(original.name);
    }
  });
}

// Returns the already-generated thumbnail for a photo, or null when none
// exists yet. Never renders: safe for anonymous, high-traffic routes.
// Thumbnails are rendered when a photo is attached to a listing and on
// the signed-in photo route, so public traffic almost always hits one.
export async function getExistingListingThumbnail(original: File): Promise<File | null> {
  const thumbnail = thumbnailFileFor(original);
  const [exists] = await thumbnail.exists();
  return exists ? thumbnail : null;
}
