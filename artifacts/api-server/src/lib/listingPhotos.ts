import { randomUUID } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import { contributionUploadsTable, db } from "@workspace/db";
import { ObjectStorageService } from "./objectStorage";
import { detectContributionPhotoType, MAX_CONTRIBUTION_PHOTO_BYTES } from "./contributionPolicy";
import { getOrCreateListingThumbnail } from "./listingPhotoVariants";
import type { File } from "@google-cloud/storage";

const storage = new ObjectStorageService();

// Listings created before the seller-photo rule went live keep their original
// catalog image. New listings must use photos of the seller's actual item.
export const SELLER_PHOTO_RULE_STARTED_AT = new Date("2026-11-13T03:42:26.000Z");

export function listingPhotoUrls(listing: {
  photoSource?: string;
  photoIds?: string[];
  createdAt?: Date | string;
  catalogImageUrl?: string | null;
}) {
  if (listing.photoSource === "upload") {
    return (listing.photoIds ?? []).map(id => `/api/collectors/listing-photos/${id}`);
  }
  const createdAt = listing.createdAt ? new Date(listing.createdAt) : null;
  return createdAt && createdAt < SELLER_PHOTO_RULE_STARTED_AT && listing.catalogImageUrl
    ? [listing.catalogImageUrl]
    : [];
}

// Use the existing authenticated, rate-limited upload registration. Only the
// uploader can attach a file; immutable snapshots prevent signed-URL rewrites.
export async function prepareListingPhotos(memberId: string, source: string, ids: string[]) {
  if (source !== "upload") {
    throw new Error("Catalog pictures cannot be used in a listing. Upload photos of the actual item.");
  }
  if (!ids.length || ids.length > 5 || new Set(ids).size !== ids.length) {
    throw new Error("Upload between one and five photos for your listing.");
  }
  for (const id of ids) {
    const [upload] = await db.select().from(contributionUploadsTable).where(and(
      eq(contributionUploadsTable.id, id), eq(contributionUploadsTable.memberId, memberId),
    ));
    if (!upload) throw new Error("A listing photo does not belong to your account.");
    if (upload.consumedAt && upload.objectPath.startsWith("/objects/listing-photos/")) continue;
    if (upload.purpose !== "listing") throw new Error("Upload this photo through the marketplace listing form.");
    if (upload.consumedAt || upload.createdAt < new Date(Date.now() - 60 * 60 * 1000)) {
      throw new Error("A photo upload has expired or was already used. Upload it again.");
    }
    const original = await storage.getObjectEntityFile(upload.objectPath);
    const objectId = randomUUID();
    const prefix = original.name.slice(0, original.name.lastIndexOf("uploads/"));
    const snapshot = original.bucket.file(`${prefix}listing-photos/${objectId}`);
    let thumbnail: File | undefined;
    try {
      await original.copy(snapshot);
      const [metadata] = await snapshot.getMetadata();
      const size = Number(metadata.size);
      if (size !== upload.size || size < 1 || size > MAX_CONTRIBUTION_PHOTO_BYTES || metadata.contentType !== upload.contentType) {
        throw new Error("Invalid photo metadata.");
      }
      const [bytes] = await snapshot.download({ start: 0, end: 15 });
      if (detectContributionPhotoType(bytes) !== upload.contentType) throw new Error("Invalid image contents.");
      thumbnail = await getOrCreateListingThumbnail(snapshot);
      const saved = await db.update(contributionUploadsTable).set({
        objectPath: `/objects/listing-photos/${objectId}`, consumedAt: new Date(),
      }).where(and(
        eq(contributionUploadsTable.id, id), eq(contributionUploadsTable.memberId, memberId),
        isNull(contributionUploadsTable.consumedAt),
        gt(contributionUploadsTable.createdAt, new Date(Date.now() - 60 * 60 * 1000)),
      )).returning({ id: contributionUploadsTable.id });
      if (!saved.length) throw new Error("Photo upload was already used. Please retry.");
    } catch {
      await Promise.all([
        snapshot.delete().catch(() => undefined),
        thumbnail?.delete().catch(() => undefined),
      ]);
      throw new Error("A photo could not be validated. Upload a valid JPEG, PNG, or WebP image and retry.");
    }
  }
  return ids;
}
