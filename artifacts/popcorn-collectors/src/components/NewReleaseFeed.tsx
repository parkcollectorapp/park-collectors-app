import type { ReactNode } from 'react';
import type { Bucket } from '@workspace/api-client-react';
import { referenceCatalogItems } from '@/lib/referenceCatalog';
import { ReferenceCard } from './CatalogChooser';

export function upcomingReferenceReleases(now = new Date()) {
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now);
  return referenceCatalogItems.filter(item =>
    item.releaseStatus === 'announced' && (!item.releaseDate || item.releaseDate > today));
}

export function NewReleaseFeed({ buckets, renderBucket }: {
  buckets: Bucket[];
  renderBucket: (bucket: Bucket) => ReactNode;
}) {
  const entries = [
    ...buckets.map(bucket => ({
      key: `bucket-${bucket.id}`, date: bucket.releaseDate,
      render: () => renderBucket(bucket),
    })),
    ...upcomingReferenceReleases().map(item => ({
      key: item.id, date: item.releaseDate,
      render: () => <ReferenceCard item={item} index={0} />,
    })),
  ].sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'));

  return <div className="bucket-grid">{entries.map(entry =>
    <div key={entry.key}>{entry.render()}</div>)}</div>;
}
