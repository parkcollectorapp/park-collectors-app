import { RESEARCH_CATEGORIES, type ResearchCategory } from "./releaseResearchCategories";

export type VerifiedReleaseCandidate = {
  category: ResearchCategory;
  name: string;
  year: number;
  resort: string;
  location: string;
  releaseDate: string;
  price: string | null;
  imageUrl: string | null;
};

type Finding = {
  title: string;
  summary: string;
  url: string;
  sourceImageUrl?: string | null;
};

const trustedParkDomains = [
  "disney.go.com",
  "disneyparksblog.com",
  "tokyodisneyresort.jp",
  "disneylandparis.com",
  "hongkongdisneyland.com",
  "shanghaidisneyresort.com",
  "universalorlando.com",
  "universalstudioshollywood.com",
  "dollywood.com",
  "seaworld.com",
  "shopdisney.com",
];

const categoryTitlePatterns: Record<ResearchCategory, RegExp> = {
  buckets: /\bpopcorn\s+buckets?\b/i,
  sippers: /\bsippers?\b/i,
  pins: /\bpins?(?:\s+set)?\b/i,
  loungefly: /\bloungefly\b/i,
  ears: /\b(?:ear\s+headbands?|ears?)\b/i,
  medallions: /\bmedallions?\b/i,
  "ice-cream-buckets": /\bice[\s-]+cream\s+buckets?\b/i,
};

const parks: Array<{ match: RegExp; resort: string; location: string }> = [
  { match: /\bTokyo\s+Disneyland\b/i, resort: "Tokyo Disney Resort", location: "Tokyo Disneyland" },
  { match: /\bTokyo\s+DisneySea\b/i, resort: "Tokyo Disney Resort", location: "Tokyo DisneySea" },
  { match: /\bTokyo\s+Disney\s+Resort\b/i, resort: "Tokyo Disney Resort", location: "Tokyo Disney Resort" },
  { match: /\bDisneyland\s+Paris\b/i, resort: "Disneyland Paris", location: "Disneyland Paris" },
  { match: /\bWalt\s+Disney\s+Studios\s+Park\b/i, resort: "Disneyland Paris", location: "Walt Disney Studios Park" },
  { match: /\bHong\s+Kong\s+Disneyland\b/i, resort: "Hong Kong Disneyland", location: "Hong Kong Disneyland" },
  { match: /\bShanghai\s+Disneyland\b/i, resort: "Shanghai Disney Resort", location: "Shanghai Disneyland" },
  { match: /\bDisneyland\s+Park\b/i, resort: "Disneyland Resort", location: "Disneyland Park" },
  { match: /\bDisney\s+California\s+Adventure\b/i, resort: "Disneyland Resort", location: "Disney California Adventure" },
  { match: /\bAnimal\s+Kingdom\b/i, resort: "Walt Disney World", location: "Disney's Animal Kingdom" },
  { match: /\bHollywood\s+Studios\b/i, resort: "Walt Disney World", location: "Disney's Hollywood Studios" },
  { match: /\bMagic\s+Kingdom\b/i, resort: "Walt Disney World", location: "Magic Kingdom" },
  { match: /\bEPCOT\b/i, resort: "Walt Disney World", location: "EPCOT" },
  { match: /\bWalt\s+Disney\s+World\b/i, resort: "Walt Disney World", location: "Walt Disney World" },
  { match: /\bUniversal\s+Studios\s+Florida\b/i, resort: "Universal Orlando Resort", location: "Universal Studios Florida" },
  { match: /\bIslands\s+of\s+Adventure\b/i, resort: "Universal Orlando Resort", location: "Universal Islands of Adventure" },
  { match: /\bVolcano\s+Bay\b/i, resort: "Universal Orlando Resort", location: "Universal Volcano Bay" },
  { match: /\bEpic\s+Universe\b/i, resort: "Universal Orlando Resort", location: "Universal Epic Universe" },
  { match: /\bUniversal\s+Orlando(?:\s+Resort)?\b/i, resort: "Universal Orlando Resort", location: "Universal Orlando Resort" },
  { match: /\bUniversal\s+Studios\s+Hollywood\b/i, resort: "Universal Studios Hollywood", location: "Universal Studios Hollywood" },
  { match: /\bDollywood\b/i, resort: "Dollywood", location: "Dollywood Theme Park" },
  { match: /\bSeaWorld\s+Orlando\b/i, resort: "SeaWorld Orlando", location: "SeaWorld Orlando" },
  { match: /\bSeaWorld\s+San\s+Diego\b/i, resort: "SeaWorld San Diego", location: "SeaWorld San Diego" },
  { match: /\bSeaWorld\s+San\s+Antonio\b/i, resort: "SeaWorld San Antonio", location: "SeaWorld San Antonio" },
];

function trustedSource(url: string, trustedDomains: readonly string[] = trustedParkDomains) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" &&
      trustedDomains.some(domain => parsed.hostname === domain || parsed.hostname.endsWith(`.${domain}`));
  } catch {
    return false;
  }
}

function detectCategory(title: string): ResearchCategory | null {
  const matches = RESEARCH_CATEGORIES.filter(category => categoryTitlePatterns[category].test(title));
  return matches.length === 1 ? matches[0] : null;
}

export function isReReleaseEvidence(text: string) {
  return /\b(?:re[- ]?release|reissue|return(?:s|ed|ing)?|restock(?:ed)?|back by popular demand|previously released)\b/i.test(text);
}

export function hasNewDesignEvidence(text: string) {
  if (isReReleaseEvidence(text)) return false;
  return /\b(?:brand[- ]new|new design|debut(?:s|ed|ing)?|introduc(?:es|ed|ing)|unveil(?:s|ed|ing)|launch(?:es|ed|ing)|available for the first time|newly released)\b/i.test(text);
}

function releaseDateFromEvidence(text: string): string | null {
  const monthNames = "January|February|March|April|May|June|July|August|September|October|November|December";
  const datePattern = new RegExp(`\\b(${monthNames})\\s+(\\d{1,2})(?:st|nd|rd|th)?[,]?\\s+(20\\d{2})\\b`, "ig");
  for (const match of text.matchAll(datePattern)) {
    const start = Math.max(0, (match.index ?? 0) - 70);
    const end = Math.min(text.length, (match.index ?? 0) + match[0].length + 70);
    const context = text.slice(start, end);
    if (!/\b(?:available|release|debut|launch|arriv|on sale|start(?:s|ing)?)\b/i.test(context) ||
        /\b(?:published|posted|updated|article|story)\s+(?:on|at|in)?\s*$/i.test(text.slice(start, match.index))) continue;
    const month = new Date(`${match[1]} 1, ${match[3]}`).getMonth() + 1;
    const day = Number(match[2]);
    const date = new Date(Date.UTC(Number(match[3]), month - 1, day));
    if (date.getUTCFullYear() !== Number(match[3]) || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) continue;
    return `${match[3]}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }
  return null;
}

export function nameFromTitle(title: string, category: ResearchCategory): string | null {
  let clean = title.split(/\s+(?:\||—|–|-)\s+/)[0]
    .replace(/^(?:disney parks blog|disney parks|park news|new release)\s*[:—–-]\s*/i, "")
    .replace(/^(?:introducing|unveiled?|announcing|new|brand[- ]new|first look at)\s+/i, "")
    .replace(/[.!?].*$/, "")
    .replace(/\s+/g, " ")
    .trim();
  const term = categoryTitlePatterns[category];
  const match = term.exec(clean);
  if (!match) return null;
  clean = clean.slice(0, match.index + match[0].length).trim();
  clean = clean.replace(/\b(?:arrives?|coming(?:\s+soon|\s+to)?|revealed|announced|unveiled|debuting|launching|released)\b.*$/i, "").trim();
  if (clean.length < 8 || clean.length > 160 || !/[a-z]{3}/i.test(clean)) return null;
  if (/^(?:disney\s+)?(?:new\s+)?(?:popcorn\s+)?(?:bucket|sipper|pin|loungefly|ears?|medallion)s?$/i.test(clean)) return null;
  return clean;
}

function locationFromEvidence(text: string) {
  return parks.find(park => park.match.test(text)) ?? null;
}

function imageUrlFromFinding(value: string | null | undefined) {
  if (!value || value.length > 2048) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

export function extractVerifiedReleaseCandidate(
  finding: Finding,
  now = new Date(),
  options: { trustedDomains?: readonly string[]; categories?: readonly ResearchCategory[] } = {},
): VerifiedReleaseCandidate | null {
  if (!trustedSource(finding.url, options.trustedDomains)) return null;
  const category = detectCategory(finding.title);
  if (!category || (options.categories && !options.categories.includes(category))) return null;
  const evidence = `${finding.title}. ${finding.summary}`;
  if (!hasNewDesignEvidence(evidence)) return null;
  const releaseDate = releaseDateFromEvidence(evidence);
  if (!releaseDate) return null;
  const monthStart = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York", year: "numeric", month: "2-digit",
  }).format(now).slice(0, 7) + "-01";
  if (releaseDate < monthStart) return null;
  const place = locationFromEvidence(evidence);
  if (!place) return null;
  const name = nameFromTitle(finding.title, category);
  if (!name) return null;
  const year = Number(releaseDate.slice(0, 4));
  const price = evidence.match(/(?:US\$|\$)\s?\d+(?:\.\d{2})?/)?.[0]?.replace(/\s+/g, "") ?? null;
  return {
    category,
    name,
    year,
    resort: place.resort,
    location: place.location,
    releaseDate,
    price,
    imageUrl: imageUrlFromFinding(finding.sourceImageUrl),
  };
}
