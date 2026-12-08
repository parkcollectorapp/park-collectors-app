export type PhotoCatalogCandidate = {
  key: string;
  id: string;
  kind: "bucket" | "reference";
  category: "buckets" | "sippers" | "pins" | "loungefly" | "ears" | "medallions" | "ice-cream-buckets";
  name: string;
  year: number | null;
  context: string;
  imageUrl: string | null;
  notes: string;
};

export type ParsedPhotoIdentification = {
  matches: Array<{ candidate: PhotoCatalogCandidate; reason: string }>;
  visualDescription: string;
  searchQuery: string;
};

export function parsePhotoIdentification(
  content: string,
  candidates: ReadonlyMap<string, PhotoCatalogCandidate>,
): ParsedPhotoIdentification {
  const parsed: unknown = JSON.parse(content);
  if (!parsed || typeof parsed !== "object" || !Array.isArray((parsed as { matches?: unknown }).matches)) {
    throw new Error("Photo identification returned an invalid response.");
  }
  const matches = (parsed as { matches: unknown[] }).matches;
  const seen = new Set<string>();
  const result: Array<{ candidate: PhotoCatalogCandidate; reason: string }> = [];
  for (const raw of matches) {
    if (!raw || typeof raw !== "object") continue;
    const value = raw as Record<string, unknown>;
    if (typeof value.key !== "string" || seen.has(value.key)) continue;
    const candidate = candidates.get(value.key);
    if (!candidate) continue;
    seen.add(value.key);
    result.push({
      candidate,
      reason: typeof value.reason === "string" ? value.reason.trim().slice(0, 180) : "",
    });
    if (result.length === 5) break;
  }
  const visualDescription = typeof (parsed as { visualDescription?: unknown }).visualDescription === "string"
    ? (parsed as { visualDescription: string }).visualDescription.trim().replace(/\s+/g, " ").slice(0, 240)
    : "";
  const searchQuery = typeof (parsed as { searchQuery?: unknown }).searchQuery === "string"
    ? (parsed as { searchQuery: string }).searchQuery.trim().replace(/\s+/g, " ").slice(0, 180)
    : "";
  return { matches: result, visualDescription, searchQuery };
}

export function parsePhotoMatchKeys(
  content: string,
  candidates: ReadonlyMap<string, PhotoCatalogCandidate>,
): Array<{ candidate: PhotoCatalogCandidate; reason: string }> {
  return parsePhotoIdentification(content, candidates).matches;
}
