import type { ReactNode } from 'react';
import { Link } from 'wouter';
import type { ReferenceCatalogItem } from '@/lib/referenceCatalog';
import { ItemPhoto } from './CatalogChooser';
import { pinBoardPhoto } from '@/lib/pinBoardPhotos';
import './pin-board.css';

const tilts = [-2.5, 1.8, -1, 2.6, -1.8, 0.8, 2.2, -2.8];

/** Presentational cork board for pins. `renderControls` adds owner-only actions per pin. */
export function PinBoard({ items, title = 'Pin Board', renderControls }: { items: ReferenceCatalogItem[]; title?: string; renderControls?: (item: ReferenceCatalogItem) => ReactNode }) {
  return <div className="pb-frame" data-testid="board-pins">
    <div className="pb-cork">
      <div className="pb-plaque"><span>{title}</span></div>
      <ul className="pb-grid" aria-label={`${title}: ${items.length} pins`}>
        {items.map((item, i) => <li key={item.id} className="pb-pin" style={{ ['--tilt' as string]: `${tilts[i % tilts.length]}deg`, animationDelay: `${Math.min(i, 12) * 40}ms` }} data-testid={`card-collection-${item.id}`}>
          <Link href={`/catalog/${item.category}/${item.id}`} className="pb-photo-link" aria-label={`View details for ${item.name}`} title={item.name} data-testid={`link-collection-item-${item.id}`}><ItemPhoto item={pinBoardPhoto(item)} /></Link>
          <div className="pb-controls">
            {renderControls?.(item)}
          </div>
        </li>)}
      </ul>
    </div>
  </div>;
}
