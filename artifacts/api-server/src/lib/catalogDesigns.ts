import type { bucketsTable } from "@workspace/db";
import { isNewReleaseForMonth, releaseDay } from "./upcomingReleases";

export type CatalogRecord = Omit<typeof bucketsTable.$inferSelect, "releaseHistory" | "originalPrice" | "rareFact" | "behindBucketStory"> & {
  releaseHistory?: (typeof bucketsTable.$inferSelect)["releaseHistory"];
  originalPrice?: string | null;
  rareFact?: string | null;
  behindBucketStory?: string | null;
};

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
    // Retired URLs and contribution selections resolve to the surviving row,
    // but only once this database has applied the owner-approved merge.
    if (["3", "6", "10"].includes(id) && canonicalIds.get("2") === "2") return "2";
    if (["256", "259"].includes(id) && canonicalIds.get("311") === "311") return "311";
    if (id === "189" && canonicalIds.get("188") === "188") return "188";
    if (["179", "180"].includes(id) && canonicalIds.get("177") === "177") return "177";
    if (id === "146" && canonicalIds.get("148") === "148") return "148";
    if (["167", "169"].includes(id) && canonicalIds.get("154") === "154") return "154";
    if (["301", "302"].includes(id) && canonicalIds.get("293") === "293") return "293";
    if (["98", "128"].includes(id) && canonicalIds.get("96") === "96") return "96";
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
      // Physically merged releases remain searchable and visible in the existing
      // release-history UI without recreating their deleted catalog records.
      const displayReleases = releases.flatMap(record =>
        record.releaseHistory?.length
          ? record.releaseHistory.map(release => ({ ...record, ...release, releaseHistory: [] }))
          : [record],
      ).sort((a, b) => (a.releaseDate ?? "9999").localeCompare(b.releaseDate ?? "9999") || a.id.localeCompare(b.id));
      return {
        ...primary,
        id,
        imageUrl: primary.imageUrl ?? releases.find((record) => record.imageUrl)?.imageUrl ?? null,
        originalPrice: primary.originalPrice ?? releases.find(record => record.originalPrice)?.originalPrice ?? null,
        rareFact: primary.rareFact ?? releases.find(record => record.rareFact)?.rareFact ?? null,
        behindBucketStory: primary.behindBucketStory ?? releases.find(record => record.behindBucketStory)?.behindBucketStory ?? null,
        owned: releases.some((record) => record.owned),
        characters: [...new Set(releases.flatMap((record) => record.characters))],
        seasons: [...new Set(releases.flatMap((record) => record.seasons))],
        festivals: [...new Set(releases.flatMap((record) => record.festivals))],
        isNew: displayReleases.some((record) => isNewReleaseForMonth(record.releaseDate, today, record.datePrecision)),
        releases: displayReleases,
      };
    });
  }

  function upcomingDesigns(records: CatalogRecord[], today = releaseDay()) {
    return groupCatalogRecords(records, today)
      .filter((design) => design.isNew)
      .map((design) => {
        const next = design.releases.find((release) => isNewReleaseForMonth(release.releaseDate, today, release.datePrecision))!;
        return { ...design, releaseDate: next.releaseDate, datePrecision: next.datePrecision, year: next.year, destination: next.destination, park: next.park };
      })
      .sort((a, b) => (a.releaseDate ?? "9999").localeCompare(b.releaseDate ?? "9999") || a.id.localeCompare(b.id));
  }

  return { canonicalDesignId, designReleaseIds, selectedDesignIds, groupCatalogRecords, upcomingDesigns };
}
