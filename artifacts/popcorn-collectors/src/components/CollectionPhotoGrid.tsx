import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { Link } from 'wouter';
import './collection-photo-grid.css';

export type CollectionPhotoItem = {
  id: string;
  name: string;
  imageUrl?: string | null;
  href: string;
};

function CollectionPhotoTile({ item, testPrefix }: { item: CollectionPhotoItem; testPrefix: string }) {
  const [failed, setFailed] = useState(false);
  const imageUrl = item.imageUrl?.trim();
  return <Link
    href={item.href}
    className="collection-photo-tile"
    aria-label={`View details for ${item.name}`}
    data-testid={`link-${testPrefix}-${item.id}`}
  >
    {imageUrl && !failed
      ? <img
          className="collection-photo-image"
          src={imageUrl}
          alt={item.name}
          loading="lazy"
          onError={() => setFailed(true)}
          data-testid={`img-${testPrefix}-${item.id}`}
        />
      : <span className="collection-photo-placeholder" aria-hidden="true">
          <Sparkles size={28} />
        </span>}
  </Link>;
}

export function CollectionPhotoGrid({ items, testPrefix }: {
  items: CollectionPhotoItem[];
  testPrefix: string;
}) {
  return <div className="collection-photo-grid" data-testid={`grid-${testPrefix}`}>
    {items.map(item => <CollectionPhotoTile key={item.id} item={item} testPrefix={testPrefix} />)}
  </div>;
}
