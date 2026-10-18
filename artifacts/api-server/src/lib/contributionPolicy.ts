export const MAX_CONTRIBUTION_PHOTO_BYTES = 8 * 1024 * 1024;

export function detectContributionPhotoType(bytes: Uint8Array): string | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (Buffer.from(bytes.subarray(0, 8)).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return "image/png";
  if (Buffer.from(bytes.subarray(0, 4)).toString() === "RIFF" &&
      Buffer.from(bytes.subarray(8, 12)).toString() === "WEBP") return "image/webp";
  return null;
}

export function mayReadContributionPhoto(status: string, submitter: string, viewer: string | null, isAdmin: boolean): boolean {
  return status === "approved" || (!!viewer && (viewer === submitter || isAdmin));
}
