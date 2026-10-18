import type { bucketsTable } from "@workspace/db";
import { isUpcomingRelease, releaseDay } from "./upcomingReleases";

export type CatalogRecord = typeof bucketsTable.$inferSelect;

export type DesignMembership = { releaseId: string; canonicalId: string };

// Each caller uses one database snapshot, never a name-based registry.
export function catalogDesigns(members: readonly DesignMembership[]) {
  const canonicalIds = new Map(members.map((member) => [member.releaseId, member.canonicalId]));
  const releaseGroups = new Map<string, string[]>();
  for (const member of members) {
    const group = releaseGroups.get(member.canonicalId) ?? [];
    group.push(member.releaseId);
    releaseGroups.set(member.canonicalId, group);
  }

  function canonicalDesignId(id: string): string {
    return canonicalIds.get(id) ?? id;
  }

  function designReleaseIds(id: string): readonly string[] {
    return releaseGroups.get(canonicalDesignId(id)) ?? [id];
  }

  function selectedDesignIds(
    states: readonly { bucketId: string; owned: boolean; wishlisted: boolean }[],
    field: "owned" | "wishlisted",
  ): Set<string> {
    return new Set(states.filter((state) => state[field]).map((state) => canonicalDesignId(state.bucketId)));
  }

  function groupCatalogRecords(records: CatalogRecord[], today = releaseDay()) {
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

  function upcomingDesigns(records: CatalogRecord[], today = releaseDay()) {
    return groupCatalogRecords(records, today)
      .filter((design) => design.isNew)
      .map((design) => {
        const next = design.releases.find((release) => isUpcomingRelease(release.releaseDate, today))!;
        return { ...design, releaseDate: next.releaseDate, year: next.year, destination: next.destination, park: next.park };
      })
      .sort((a, b) => a.releaseDate!.localeCompare(b.releaseDate!) || a.id.localeCompare(b.id));
  }

  return { canonicalDesignId, designReleaseIds, selectedDesignIds, groupCatalogRecords, upcomingDesigns };
}
