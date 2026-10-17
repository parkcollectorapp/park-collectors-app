// Catalog entries are owner-supplied announcements. Never infer a future
// release from an import timestamp or a missing release date.
export function releaseDay(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function isUpcomingRelease(
  releaseDate: string | null | undefined,
  today = releaseDay(),
): boolean {
  return !!releaseDate && releaseDate > today;
}
