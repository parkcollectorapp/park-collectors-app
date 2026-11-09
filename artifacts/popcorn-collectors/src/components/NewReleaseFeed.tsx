import { useState, type ReactNode } from 'react';
import type { Bucket } from '@workspace/api-client-react';
import { referenceCatalogItems } from '@/lib/referenceCatalog';
import { countBy, collectorCategoryLabel, type CollectorCategory } from '@/lib/collectorCategories';
import { CategorySelector } from './CategorySelector';
import { ReferenceCard } from './CatalogChooser';

export function upcomingReferenceReleases(now = new Date()) {
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now);
  return referenceCatalogItems.filter(item =>
    item.releaseStatus === 'announced' && (!item.releaseDate || item.releaseDate >= `${today.slice(0, 7)}-01`));
}

export function releaseEntries(buckets: Bucket[], now = new Date()) {
  return [
    ...buckets.map(bucket => ({ key: `bucket-${bucket.id}`, date: bucket.releaseDate, category: 'buckets' as CollectorCategory, bucket, item: undefined })),
    ...upcomingReferenceReleases(now).map(item => ({ key: item.id, date: item.releaseDate, category: item.category as CollectorCategory, bucket: undefined, item })),
  ].sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'));
}

export function NewReleaseFeed({ buckets, renderBucket }: {
  buckets: Bucket[];
  renderBucket: (bucket: Bucket) => ReactNode;
}) {
  const [category, setCategory] = useState<CollectorCategory>('buckets');
  const all = releaseEntries(buckets);
  const counts = countBy(all, e => e.category);
  const entries = all.filter(e => e.category === category);
  return <>
    <CategorySelector label="New release categories" testPrefix="releases" active={category} counts={counts} noun={['release', 'releases']} onSelect={setCategory} />
    {entries.length ? <div className="bucket-grid">{entries.map(entry =>
      <div key={entry.key}>{entry.bucket ? renderBucket(entry.bucket) : entry.item ? <ReferenceCard item={entry.item} index={0} /> : null}</div>)}</div>
      : <div className="empty-panel" role="status" data-testid="empty-releases"><h3 className="story">Nothing announced in {collectorCategoryLabel(category)}</h3><p>No current-month or upcoming {collectorCategoryLabel(category).toLowerCase()} releases announced. Choose another category above.</p></div>}
  </>;
}
