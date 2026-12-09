import source from './reference-data/disneyMedallionCollectors2026.json';
import type { ReferenceCatalogItem } from './reference-catalog';

type DisneyMedallionSourceRecord = ReferenceCatalogItem & { sourceId: string };

export const disneyMedallionCollectorRecords = source.items as DisneyMedallionSourceRecord[];

export function mergeDisneyMedallionCollectorRecords(records: ReferenceCatalogItem[]) {
  const byId = new Map(records.map((record) => [record.id, record]));

  for (const sourceRecord of disneyMedallionCollectorRecords) {
    const current = byId.get(sourceRecord.id);
    if (!current) {
      byId.set(sourceRecord.id, sourceRecord);
      continue;
    }

    const sourceDetails = `Disney Medallion Collectors details: Location: ${sourceRecord.location}. ${sourceRecord.notes}`;
    const additionalImages = [
      ...(current.additionalImages ?? []),
      { url: sourceRecord.imageUrl, caption: `Front — ${sourceRecord.name}`, credit: sourceRecord.imageCredit },
      ...(sourceRecord.additionalImages ?? []),
    ];
    const additionalSources = [
      ...(current.additionalSources ?? []),
      {
        title: sourceRecord.sourceTitle,
        url: sourceRecord.sourceUrl,
        reportedOn: sourceRecord.reportedOn,
      },
    ];

    byId.set(sourceRecord.id, {
      ...current,
      availability: sourceRecord.availability ?? current.availability,
      additionalImages,
      additionalSources,
      notes: [current.notes, sourceDetails].filter(Boolean).join('\n\n'),
    });
  }

  return [...byId.values()];
}
