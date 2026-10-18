import type { bucketsTable } from "@workspace/db";
import { isUpcomingRelease, releaseDay } from "./upcomingReleases";

export type CatalogRecord = typeof bucketsTable.$inferSelect;

// Only owner-confirmed identical designs belong here. Never group by name.
const confirmedDesigns: readonly (readonly string[])[] = [["24", "28"]];

export function designReleaseIds(id: string): readonly string[] {
  return confirmedDesigns.find((ids) => ids.includes(id)) ?? [id];
}

export function canonicalDesignId(id: string): string {
  return designReleaseIds(id)[0];
}

export function selectedDesignIds(
  states: readonly { bucketId: string; owned: boolean; wishlisted: boolean }[],
  field: "owned" | "wishlisted",
): Set<string> {
  return new Set(states.filter((state) => state[field]).map((state) => canonicalDesignId(state.bucketId)));
}

export function groupCatalogRecords(records: CatalogRecord[], today = releaseDay()) {
  const groups = new Map<string, CatalogRecord[]>();
  for (const record of records) {
    const id = canonicalDesignId(record.id);
    groups.set(id, [...(groups.get(id) ?? []), record]);
  }
  return [...groups.entries()].map(([id, releases]) => {
    releases.sort((a, b) => (a.releaseDate ?? "9999").localeCompare(b.releaseDate ?? "9999") || a.id.localeCompare(b.id));
    const primary = releases.find((record) => record.id === id) ?? releases[0];
    return {
      ...primary,
      id,
      imageUrl: primary.imageUrl ?? releases.find((record) => record.imageUrl)?.imageUrl ?? null,
      owned: releases.some((record) => record.owned),
      characters: [...new Set(releases.flatMap((record) => record.characters))],
      seasons: [...new Set(releases.flatMap((record) => record.seasons))],
      festivals: [...new Set(releases.flatMap((record) => record.festivals))],
      isNew: releases.some((record) => isUpcomingRelease(record.releaseDate, today)),
      releases,
    };
  });
}

export function upcomingDesigns(records: CatalogRecord[], today = releaseDay()) {
  return groupCatalogRecords(records, today)
    .filter((design) => design.isNew)
    .map((design) => {
      const next = design.releases.find((release) => isUpcomingRelease(release.releaseDate, today))!;
      return { ...design, releaseDate: next.releaseDate, year: next.year, destination: next.destination, park: next.park };
    })
    .sort((a, b) => a.releaseDate!.localeCompare(b.releaseDate!) || a.id.localeCompare(b.id));
}
