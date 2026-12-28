import { isIP } from "node:net";
import { canonicalSource } from "./releaseResearch";
import { proxyBraveSearch } from "./braveSearchTransport";

export interface BucketAnnouncementSource {
  domain: string;
  name: string;
  feedUrl: string;
  query: string;
}

export interface BucketAnnouncementArticle {
  source: BucketAnnouncementSource;
  url: string;
  title: string;
  summary: string;
  sourceImageUrl: string | null;
}

export const BUCKET_ANNOUNCEMENT_SOURCES: BucketAnnouncementSource[] = [
  {
    domain: "disneyparksblog.com",
    name: "Disney Parks Blog",
    feedUrl: "https://disneyparksblog.com/feed/",
    query: 'site:disneyparksblog.com "popcorn bucket"',
  },
  {
    domain: "disneyfoodblog.com",
    name: "Disney Food Blog",
    feedUrl: "https://www.disneyfoodblog.com/feed/",
    query: 'site:disneyfoodblog.com "popcorn bucket"',
  },
  {
    domain: "wdwnt.com",
    name: "WDWNT",
    feedUrl: "https://wdwnt.com/feed/",
    query: 'site:wdwnt.com "popcorn bucket"',
  },
  {
    domain: "mickeyviews.com",
    name: "Mickey Views",
    feedUrl: "https://mickeyviews.com/feed/",
    query: 'site:mickeyviews.com "popcorn bucket"',
  },
];

const MAX_FEED_BYTES = 2_000_000;
const MAX_ARTICLES_PER_SOURCE = 6;
const ALLOWED_HOST = (host: string, domain: string) =>
  host === domain || host.endsWith(`.${domain}`);

function decodeEntities(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);?/gi, (_match, hex: string) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);?/g, (_match, dec: string) => String.fromCodePoint(Number(dec)))
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"').replace(/&apos;|&#39;/gi, "'");
}

function plainText(value: string): string {
  return decodeEntities(value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, "$1")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, " ")
    .replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")).trim();
}

function xmlTag(block: string, name: string): string {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}\\s*>`, "i").exec(block);
  return match?.[1] ?? "";
}

function xmlAttribute(block: string, tag: string, attribute: string): string {
  const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const tagMatch = new RegExp(`<${escaped}\\b([^>]*)\\/?>`, "i").exec(block);
  if (!tagMatch) return "";
  const attributeMatch = new RegExp(`\\b${attribute}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i").exec(tagMatch[1]!);
  return attributeMatch?.[1] ?? attributeMatch?.[2] ?? "";
}

function imageFromFeedItem(block: string): string | null {
  const raw = xmlAttribute(block, "media:content", "url") ||
    xmlAttribute(block, "media:thumbnail", "url") ||
    xmlAttribute(block, "enclosure", "url");
  try {
    const url = new URL(decodeEntities(raw));
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}

export function parseAnnouncementFeed(xml: string, source: BucketAnnouncementSource): BucketAnnouncementArticle[] {
  const blocks = [...xml.matchAll(/<(item|entry)\b[^>]*>([\s\S]*?)<\/\1\s*>/gi)].map(match => ({
    block: match[2] ?? "",
    atom: match[1]?.toLowerCase() === "entry",
  }));
  const articles: Array<{ article: BucketAnnouncementArticle; publishedAt: number; index: number }> = [];
  let index = 0;
  for (const { block, atom } of blocks) {
    const rawLink = atom
      ? xmlAttribute(block, "link", "href") || xmlTag(block, "link")
      : xmlTag(block, "link");
    const url = canonicalSource(decodeEntities(rawLink.trim()));
    const title = plainText(xmlTag(block, "title"));
    if (!url || !title) continue;
    try {
      if (!ALLOWED_HOST(new URL(url).hostname.toLowerCase(), source.domain)) continue;
    } catch { continue; }
    const summary = plainText([
      xmlTag(block, "description"),
      xmlTag(block, "content:encoded"),
      xmlTag(block, "summary"),
      xmlTag(block, "content"),
    ].filter(Boolean).join(" "));
    const published = Date.parse(xmlTag(block, "pubDate") || xmlTag(block, "published") ||
      xmlTag(block, "updated") || xmlTag(block, "dc:date"));
    articles.push({
      article: { source, url, title, summary, sourceImageUrl: imageFromFeedItem(block) },
      publishedAt: Number.isFinite(published) ? published : 0,
      index: index++,
    });
  }
  return articles.sort((left, right) => right.publishedAt - left.publishedAt || left.index - right.index)
    .slice(0, MAX_ARTICLES_PER_SOURCE).map(entry => entry.article);
}

function validSourceUrl(input: string, source: BucketAnnouncementSource): URL {
  const url = new URL(input);
  if (url.protocol !== "https:" || url.username || url.password || url.port ||
      isIP(url.hostname) || !ALLOWED_HOST(url.hostname.toLowerCase(), source.domain)) {
    throw new Error("Article URL is outside its configured source domain.");
  }
  return url;
}

async function fetchSourceText(
  input: string,
  source: BucketAnnouncementSource,
  fetchImpl: typeof fetch,
): Promise<{ text: string; url: string; contentType: string }> {
  let url = validSourceUrl(input, source);
  for (let redirects = 0; redirects <= 3; redirects++) {
    const response = await fetchImpl(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(12_000),
      headers: { "User-Agent": "ParkCollectorsBucketAnnouncementMonitor/1.0", Accept: "application/rss+xml, application/atom+xml, text/html;q=0.9, */*;q=0.5" },
    });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location || redirects === 3) throw new Error("Source redirect could not be followed safely.");
      url = validSourceUrl(new URL(location, url).href, source);
      continue;
    }
    if (!response.ok) throw new Error(`Source returned HTTP ${response.status}.`);
    const contentLength = Number(response.headers.get("content-length") ?? 0);
    if (contentLength > MAX_FEED_BYTES) throw new Error("Source response exceeded the size limit.");
    const text = await response.text();
    if (text.length > MAX_FEED_BYTES) throw new Error("Source response exceeded the size limit.");
    return { text, url: response.url || url.href, contentType: response.headers.get("content-type") ?? "" };
  }
  throw new Error("Source redirect limit reached.");
}

async function braveFallback(
  source: BucketAnnouncementSource,
  search = proxyBraveSearch,
  fetchImpl: typeof fetch = fetch,
): Promise<BucketAnnouncementArticle[]> {
  const params = new URLSearchParams({
    q: `${source.query} (new OR announced OR debut OR released)`,
    count: String(MAX_ARTICLES_PER_SOURCE),
    freshness: "pw",
    safesearch: "moderate",
    search_lang: "en",
    country: "US",
  });
  const response = await search(`/res/v1/web/search?${params}`, { method: "GET" });
  if (!response.ok) throw new Error(`Brave fallback returned HTTP ${response.status}.`);
  const body = await response.json() as { web?: { results?: Array<{ title?: unknown; url?: unknown; description?: unknown; thumbnail?: { src?: unknown } }> } };
  const results = Array.isArray(body.web?.results) ? body.web.results : [];
  return results.flatMap(result => {
    if (typeof result.title !== "string" || typeof result.url !== "string") return [];
    const url = canonicalSource(result.url);
    if (!url) return [];
    try {
      if (!ALLOWED_HOST(new URL(url).hostname.toLowerCase(), source.domain)) return [];
    } catch { return []; }
    const summary = typeof result.description === "string" ? plainText(result.description).slice(0, 12_000) : "";
    const sourceImageUrl = typeof result.thumbnail?.src === "string" ? result.thumbnail.src : null;
    return [{ source, url, title: plainText(result.title), summary, sourceImageUrl }];
  }).slice(0, MAX_ARTICLES_PER_SOURCE);
}

export async function pollBucketAnnouncementSource(
  source: BucketAnnouncementSource,
  options: {
    fetch?: typeof fetch;
    search?: typeof proxyBraveSearch;
  } = {},
): Promise<BucketAnnouncementArticle[]> {
  const fetchImpl = options.fetch ?? fetch;
  try {
    const { text } = await fetchSourceText(source.feedUrl, source, fetchImpl);
    const articles = parseAnnouncementFeed(text, source);
    if (articles.length) return articles;
    throw new Error("Feed contained no usable article entries.");
  } catch {
    return braveFallback(source, options.search ?? proxyBraveSearch, fetchImpl);
  }
}

function metaContent(html: string, property: string): string {
  const tags = html.match(/<meta\b[^>]*>/gi) ?? [];
  for (const tag of tags) {
    const key = /\b(?:property|name)\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1]?.toLowerCase();
    if (key !== property.toLowerCase()) continue;
    const content = /\bcontent\s*=\s*["']([^"']*)["']/i.exec(tag)?.[1];
    if (content) return decodeEntities(content);
  }
  return "";
}

export async function fetchBucketAnnouncementArticle(
  article: BucketAnnouncementArticle,
  fetchImpl: typeof fetch = fetch,
): Promise<BucketAnnouncementArticle> {
  const { text: html } = await fetchSourceText(article.url, article.source, fetchImpl);
  const content = /<article\b[^>]*>([\s\S]*?)<\/article\s*>/i.exec(html)?.[1] ??
    /<main\b[^>]*>([\s\S]*?)<\/main\s*>/i.exec(html)?.[1] ?? html;
  const body = plainText(content).slice(0, 120_000);
  const description = metaContent(html, "og:description") || metaContent(html, "description");
  const title = article.title || metaContent(html, "og:title");
  const image = metaContent(html, "og:image") || article.sourceImageUrl;
  return {
    ...article,
    title: plainText(title).slice(0, 500),
    summary: `${article.summary} ${description} ${body}`.replace(/\s+/g, " ").trim().slice(0, 120_000),
    sourceImageUrl: image,
  };
}

export function extractRetailPriceCents(text: string): number | null {
  const pattern = /\b(?:available\s+for|priced\s+at|price\s+of|costs?|retails?\s+for|bucket\s+for)\s+(?:US\s*)?\$\s*(\d{1,4}(?:,\d{3})*(?:\.\d{1,2})?)(?!\d)/gi;
  const values = new Set<number>();
  for (const match of text.matchAll(pattern)) {
    const amount = Number((match[1] ?? "").replaceAll(",", ""));
    if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000) continue;
    values.add(Math.round(amount * 100));
  }
  return values.size === 1 ? [...values][0]! : null;
}
