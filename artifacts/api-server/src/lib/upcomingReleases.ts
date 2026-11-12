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

// Feed visibility is broader than email eligibility: keep releases all month.
export function isNewReleaseForMonth(
  releaseDate: string | null | undefined,
  today = releaseDay(),
  datePrecision?: string | null,
): boolean {
  // An owner-confirmed availability report is not an exact release date or a
  // future announcement. Show it only in the month reported, never in emails.
  const reportedMonth = /^Available \(reported (\d{4}-\d{2}); exact release date unconfirmed\)$/.exec(datePrecision ?? "")?.[1];
  if (!releaseDate && reportedMonth) return reportedMonth === today.slice(0, 7);
  return releaseDate
    ? releaseDate >= `${today.slice(0, 7)}-01`
    : datePrecision === ANNOUNCED_DATE_TBA;
}
