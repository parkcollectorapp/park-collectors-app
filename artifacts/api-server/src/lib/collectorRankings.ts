type RankingMember = {
  id: string;
  name: string;
  ownedCount: number;
  freeYearMember: boolean;
  shareCollection: boolean;
};

// Callers supply only consenting members and the viewer. A private viewer is
// compared with public collections, never with other private member counts.
export function collectorRankings(members: RankingMember[], viewerId: string, catalogTotal: number) {
  const shared = members.filter(member => member.shareCollection);
  const entry = (member: RankingMember) => ({
    ...member,
    rank: 1 + shared.filter(other => other.id !== member.id && other.ownedCount > member.ownedCount).length,
    percentage: catalogTotal > 0 ? Math.round(member.ownedCount / catalogTotal * 1000) / 10 : 0,
  });
  const viewer = members.find(member => member.id === viewerId);
  if (!viewer) throw new Error("Ranking viewer must have a collector profile.");
  return {
    catalogTotal,
    entries: shared.sort((a, b) => b.ownedCount - a.ownedCount || a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
      .slice(0, 50).map(entry),
    yourRank: entry(viewer),
  };
}
