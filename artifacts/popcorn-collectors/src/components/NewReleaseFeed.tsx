import { useState, type ReactNode } from 'react';
import type { Bucket } from '@workspace/api-client-react';
import { referenceCatalogItems, type ReferenceCategory } from '@/lib/referenceCatalog';
import { ReferenceCard } from './CatalogChooser';

export function upcomingReferenceReleases(now = new Date()) {
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now);
  return referenceCatalogItems.filter(item =>
    item.releaseStatus === 'announced' && (!item.releaseDate || item.releaseDate >= `${today.slice(0, 7)}-01`));
}

export function NewReleaseFeed({ buckets, renderBucket }: {
  buckets: Bucket[];
  renderBucket: (bucket: Bucket) => ReactNode;
}) {
  const [category, setCategory] = useState<'all' | 'buckets' | ReferenceCategory>('all');
  const categories = [
    ['all', 'All'], ['buckets', 'Buckets'], ['sippers', 'Sippers'], ['pins', 'Pins'],
    ['loungefly', 'Loungefly'], ['ears', 'Ears'], ['medallions', 'Medallions'],
  ] as const;
  const entries = [
    ...buckets.map(bucket => ({
      key: `bucket-${bucket.id}`, date: bucket.releaseDate, category: 'buckets',
      render: () => renderBucket(bucket),
    })),
    ...upcomingReferenceReleases().map(item => ({
      key: item.id, date: item.releaseDate, category: item.category,
      render: () => <ReferenceCard item={item} index={0} />,
    })),
  ].filter(entry => category === 'all' || entry.category === category)
    .sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'));

  return <>
    <div className="rc-nav" role="group" aria-label="New release categories">
      {categories.map(([value, label]) => <button key={value} type="button"
        className={`rc-tab ${category === value ? 'active' : ''}`}
        aria-pressed={category === value} onClick={() => setCategory(value)}>{label}</button>)}
    </div>
    {entries.length ? <div className="bucket-grid">{entries.map(entry =>
      <div key={entry.key}>{entry.render()}</div>)}</div>
      : <div className="surface" role="status" style={{ padding: '1.5rem' }}>
        No current-month or upcoming {category === 'all' ? '' : categories.find(([value]) => value === category)?.[1].toLowerCase() + ' '}releases announced.
      </div>}
  </>;
}
