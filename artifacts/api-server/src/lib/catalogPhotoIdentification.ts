export type PhotoCatalogCandidate = {
  key: string;
  id: string;
  kind: "bucket" | "reference";
  category: "buckets" | "sippers" | "pins" | "loungefly" | "ears" | "medallions";
  name: string;
  year: number | null;
  context: string;
  imageUrl: string | null;
  notes: string;
};

export function parsePhotoMatchKeys(
  content: string,
  candidates: ReadonlyMap<string, PhotoCatalogCandidate>,
): Array<{ candidate: PhotoCatalogCandidate; reason: string }> {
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
  return result;
}
