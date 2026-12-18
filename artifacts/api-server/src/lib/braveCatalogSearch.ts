import { isBraveSearchConfigured, proxyBraveSearch } from "./braveSearchTransport";
import { logger } from "./logger";

export type CatalogWebResult = {
  title: string;
  url: string;
  snippet: string;
};

function isPublicWebUrl(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 2048) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && Boolean(url.hostname);
  } catch {
    return false;
  }
}

export function parseBraveCatalogResults(value: unknown): CatalogWebResult[] {
  if (!value || typeof value !== "object") return [];
  const web = (value as { web?: unknown }).web;
  const results = web && typeof web === "object" ? (web as { results?: unknown }).results : undefined;
  if (!Array.isArray(results)) return [];
  const seen = new Set<string>();
  const output: CatalogWebResult[] = [];
  for (const raw of results) {
    if (!raw || typeof raw !== "object") continue;
    const item = raw as Record<string, unknown>;
    if (!isPublicWebUrl(item.url) || typeof item.title !== "string") continue;
    const url = new URL(item.url).href;
    if (seen.has(url)) continue;
    seen.add(url);
    output.push({
      title: item.title.trim().replace(/\s+/g, " ").slice(0, 240) || "Untitled result",
      url,
      snippet: typeof item.description === "string"
        ? item.description.trim().replace(/\s+/g, " ").slice(0, 1000)
        : "",
    });
    if (output.length === 6) break;
  }
  return output;
}

export async function searchCatalogWeb(query: string): Promise<CatalogWebResult[]> {
  const trimmed = query.trim().replace(/\s+/g, " ").slice(0, 180);
  if (!trimmed) return [];
  if (!isBraveSearchConfigured()) {
    logger.warn("BRAVE_API_KEY is not configured; catalog web search is disabled.");
    return [];
  }
  const params = new URLSearchParams({
    q: trimmed,
    count: "8",
    country: "US",
    search_lang: "en",
    safesearch: "moderate",
  });
  const response = await proxyBraveSearch(`/res/v1/web/search?${params.toString()}`, {
    method: "GET",
  });
  if (!response.ok) throw new Error(`Brave web search failed with status ${response.status}.`);
  return parseBraveCatalogResults(await response.json());
}
