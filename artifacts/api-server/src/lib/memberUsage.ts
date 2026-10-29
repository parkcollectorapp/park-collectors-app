export const memberUsageFeatures = [
  "catalog", "bucket_details", "collection", "wishlist", "marketplace", "messages",
  "members", "new_releases", "reseller_dashboard", "orders", "account",
  "owner_dashboard", "other",
] as const;
export type MemberUsageFeature = typeof memberUsageFeatures[number];

export function weekStartUtc(value: Date): string {
  const date = new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return date.toISOString().slice(0, 10);
}

export function activitySeconds(previous: Date, now: Date): number {
  return Math.min(90, Math.max(0, Math.floor((now.getTime() - previous.getTime()) / 1000)));
}

export function isMemberUsageFeature(value: unknown): value is MemberUsageFeature {
  return typeof value === "string" && memberUsageFeatures.includes(value as MemberUsageFeature);
}

export function usageReportStart(currentWeek: string, weeks: number): string {
  const date = new Date(`${currentWeek}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() - ((weeks - 1) * 7));
  return date.toISOString().slice(0, 10);
}
