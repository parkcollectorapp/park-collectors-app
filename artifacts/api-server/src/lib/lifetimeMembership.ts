import { createHash } from "node:crypto";
import approvedEmailHashes from "../data/lifetimeMemberships.json";

// Owner-approved account exceptions, independent of enrollment order and dates.
// Server-only, bundled so the same grants apply in development and production.
export function hasLifetimeMembership(email: string): boolean {
  const hash = createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
  return approvedEmailHashes.includes(hash);
}
