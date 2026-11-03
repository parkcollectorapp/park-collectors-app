// Never infer a future release from an import timestamp or a missing date.
// Only the explicit owner-sourced announcement marker permits a TBA entry.
export const ANNOUNCED_DATE_TBA = "Announced (date TBA)";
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
  datePrecision?: string | null,
): boolean {
  return releaseDate ? releaseDate > today : datePrecision === ANNOUNCED_DATE_TBA;
}
