import type { ReactNode } from 'react';
import type { Bucket } from '@workspace/api-client-react';
import { catalogCharacterGroups } from '@/lib/catalogCharacterGroups';
import './catalog-character-groups.css';

export function CatalogCharacterGroups({ buckets, selectedCharacter, children }: {
  buckets: Bucket[];
  selectedCharacter: string;
  children: (bucket: Bucket) => ReactNode;
}) {
  return <div className="catalog-character-groups" data-testid="catalog-character-groups">
    <p className="catalog-group-help">Each design appears once. Mickey and Minnie name variants are grouped under Mickey Mouse and Minnie Mouse. Select Star Wars to see its characters, droids, and vehicles together, or use the Character filter to explore more.</p>
    {catalogCharacterGroups(buckets, selectedCharacter).map(group => <section
      className="catalog-character-group" key={group.character} aria-label={`${group.character} buckets`}>
      <header className="catalog-character-heading">
        <span aria-hidden="true" className="catalog-character-star">✦</span>
        <h2 className="story">{group.character}</h2>
        <span className="catalog-character-count">{group.buckets.length} {group.buckets.length === 1 ? 'bucket' : 'buckets'}</span>
      </header>
      <div className="bucket-grid">{group.buckets.map(bucket => children(bucket))}</div>
    </section>)}
  </div>;
}
