export const RESEARCH_TIMEZONE = "America/New_York";
export const RESEARCH_CATEGORIES = [
  "buckets",
  "sippers",
  "pins",
  "loungefly",
  "ears",
  "medallions",
  "ice-cream-buckets",
] as const;

export type ResearchCategory = typeof RESEARCH_CATEGORIES[number];

export function easternDay(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: RESEARCH_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const get = (type: string) => parts.find(part => part.type === type)!.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}
