import assert from "node:assert/strict";
import { test } from "node:test";
import type { File } from "@google-cloud/storage";
import sharp from "sharp";
import { getOrCreateListingThumbnail, renderListingThumbnail } from "./listingPhotoVariants";

test("listing thumbnails are smaller WebP images bounded to 720 pixels", async () => {
  const original = await sharp({
    create: {
      width: 2400,
      height: 1600,
      channels: 3,
      background: { r: 245, g: 232, b: 198 },
    },
  }).jpeg({ quality: 95 }).toBuffer();

  const thumbnail = await renderListingThumbnail(original);
  const metadata = await sharp(thumbnail).metadata();

  assert.equal(metadata.format, "webp");
  assert.equal(metadata.width, 720);
  assert.equal(metadata.height, 480);
  assert.ok(thumbnail.length < original.length);
});

test("existing photos get a cached derivative beside the private original", async () => {
  const originalBytes = await sharp({
    create: {
      width: 1280,
      height: 960,
      channels: 3,
      background: { r: 32, g: 48, b: 70 },
    },
  }).jpeg().toBuffer();
  let stored: Buffer | null = null;
  let downloads = 0;
  let saves = 0;
  let writtenName = "";
  const thumbnailFile = {
    exists: async () => [Boolean(stored)],
    save: async (contents: Buffer) => { stored = contents; saves++; },
  };
  const original = {
    name: "private-bucket/app/listing-photos/photo-id",
    bucket: { file: (name: string) => { writtenName = name; return thumbnailFile; } },
    download: async () => { downloads++; return [originalBytes]; },
  } as unknown as File;

  const first = await getOrCreateListingThumbnail(original);
  const second = await getOrCreateListingThumbnail(original);

  assert.equal(first, thumbnailFile);
  assert.equal(second, thumbnailFile);
  assert.equal(writtenName, "private-bucket/app/listing-thumbnails/photo-id.webp");
  assert.equal(downloads, 1);
  assert.equal(saves, 1);
  assert.ok(stored);
});
