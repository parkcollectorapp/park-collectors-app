import { useMemo, useState, type ReactNode } from 'react';
import type { Bucket } from '@workspace/api-client-react';
import type { DynamicReferenceCatalogItem } from '@workspace/api-client-react';
import { upcomingReferenceReleases } from '@/lib/newReleaseReferences';
export { upcomingReferenceReleases } from '@/lib/newReleaseReferences';
import { referenceCatalogWithAdditions } from '@/lib/referenceCatalog';
import { collectorCategoryCoverImages, countBy, collectorCategoryLabel, type CollectorCategory } from '@/lib/collectorCategories';
import { CategorySelector } from './CategorySelector';
import { ReferenceCard } from './CatalogChooser';

export function releaseEntries(buckets: Bucket[], now = new Date(), additions: DynamicReferenceCatalogItem[] = []) {
  return [
    ...buckets.map(bucket => ({ key: `bucket-${bucket.id}`, date: bucket.releaseDate, category: 'buckets' as CollectorCategory, bucket, item: undefined })),
    ...upcomingReferenceReleases(now, additions)
      .map(item => ({ key: item.id, date: item.releaseDate, category: item.category as CollectorCategory, bucket: undefined, item })),
  ].sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'));
}

export function NewReleaseFeed({ buckets, renderBucket, referenceAdditions = [] }: {
  buckets: Bucket[];
  renderBucket: (bucket: Bucket) => ReactNode;
  referenceAdditions?: DynamicReferenceCatalogItem[];
}) {
  const [category, setCategory] = useState<CollectorCategory>('buckets');
  const all = releaseEntries(buckets, new Date(), referenceAdditions);
  const counts = countBy(all, e => e.category);
  const referenceItems = useMemo(() => referenceCatalogWithAdditions(referenceAdditions), [referenceAdditions]);
  const images = collectorCategoryCoverImages(buckets, referenceItems);
  const entries = all.filter(e => e.category === category);
  return <>
    <CategorySelector label="New release categories" testPrefix="releases" active={category} counts={counts} images={images} noun={['release', 'releases']} onSelect={setCategory} />
    {entries.length ? <div className="bucket-grid">{entries.map(entry =>
      <div key={entry.key}>{entry.bucket ? renderBucket(entry.bucket) : entry.item ? <ReferenceCard item={entry.item} index={0} /> : null}</div>)}</div>
      : <div className="empty-panel" role="status" data-testid="empty-releases"><h3 className="story">Nothing announced in {collectorCategoryLabel(category)}</h3><p>No current-month or upcoming {collectorCategoryLabel(category).toLowerCase()} releases announced. Choose another category above.</p></div>}
  </>;
}
