import assert from "node:assert/strict";
import { test } from "node:test";
import { detectContributionPhotoType, mayReadContributionPhoto } from "./contributionPolicy";
import { SubmitBucketContributionBody, RequestContributionUploadBody, ReviewBucketContributionBody } from "@workspace/api-zod";

test("pending and rejected photos are private to the submitter and owner", () => {
  for (const status of ["pending", "rejected"]) {
    assert.equal(mayReadContributionPhoto(status, "submitter", null, false), false);
    assert.equal(mayReadContributionPhoto(status, "submitter", "another-member", false), false);
    assert.equal(mayReadContributionPhoto(status, "submitter", "submitter", false), true);
    assert.equal(mayReadContributionPhoto(status, "submitter", "owner", true), true);
  }
  assert.equal(mayReadContributionPhoto("pending", "submitter", null, true), false);
});

test("only approved photos can be read anonymously", () => {
  assert.equal(mayReadContributionPhoto("approved", "submitter", null, false), true);
});

test("recognizes actual photo signatures, not HTML or SVG disguised by a filename", () => {
  assert.equal(detectContributionPhotoType(Buffer.from([0xff, 0xd8, 0xff, 0xe0])), "image/jpeg");
  assert.equal(detectContributionPhotoType(Buffer.from([137,80,78,71,13,10,26,10])), "image/png");
  assert.equal(detectContributionPhotoType(Buffer.from("RIFF1234WEBP")), "image/webp");
  assert.equal(detectContributionPhotoType(Buffer.from("<svg>not a photo</svg>")), null);
  assert.equal(detectContributionPhotoType(Buffer.from("<html>not a photo")), null);
  assert.equal(detectContributionPhotoType(Buffer.from([])), null);
});

test("members cannot submit publication status, owner identity, or arbitrary storage paths", () => {
  const parsed = SubmitBucketContributionBody.parse({
    information: "A member observation.", status: "approved",
    reviewedBy: "pretend-owner", memberId: "someone-else",
    photoPath: "/objects/not-mine", photoUrl: "https://example.com/anything",
  });
  assert.deepEqual(parsed, { information: "A member observation." });
});

test("photo upload metadata rejects oversize and unsupported content types", () => {
  assert.equal(RequestContributionUploadBody.safeParse({ contentType: "image/png", size: 100, purpose: "contribution" }).success, true);
  assert.equal(RequestContributionUploadBody.safeParse({ contentType: "image/jpeg", size: 100, purpose: "listing" }).success, true);
  for (const input of [
    { contentType: "image/svg+xml", size: 100, purpose: "contribution" },
    { contentType: "image/png", size: 8388609, purpose: "contribution" },
    { contentType: "image/jpeg", size: 0, purpose: "contribution" },
    { contentType: "image/jpeg", size: 100, purpose: "unknown" },
    { contentType: "image/jpeg", size: 100 },
  ]) assert.equal(RequestContributionUploadBody.safeParse(input).success, false);
});

test("review accepts explicit approval or rejection only", () => {
  assert.equal(ReviewBucketContributionBody.safeParse({ decision: "approved" }).success, true);
  assert.equal(ReviewBucketContributionBody.safeParse({ decision: "rejected", reviewNote: "Please provide a source." }).success, true);
  assert.equal(ReviewBucketContributionBody.safeParse({ decision: "pending" }).success, false);
});
