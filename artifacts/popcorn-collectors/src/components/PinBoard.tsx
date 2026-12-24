import { Link } from 'wouter';
import type { ReferenceCatalogItem } from '@/lib/referenceCatalog';
import { ItemPhoto } from './CatalogChooser';
import { pinBoardPhoto } from '@/lib/pinBoardPhotos';
import { CollectionPhotoGrid } from './CollectionPhotoGrid';
import './pin-board.css';

const tilts = [-2.5, 1.8, -1, 2.6, -1.8, 0.8, 2.2, -2.8];

/** Pins link to their detail pages, where collection actions remain available. */
export function PinBoard({ items, title = 'Pin Board', photoOnly = false }: { items: ReferenceCatalogItem[]; title?: string; photoOnly?: boolean }) {
  if (photoOnly) {
    return <CollectionPhotoGrid
      testPrefix="collection-pins"
      items={items.map(item => {
        const photo = pinBoardPhoto(item);
        return { id: item.id, name: item.name, imageUrl: photo.imageUrl, href: `/catalog/${item.category}/${item.id}` };
      })}
    />;
  }
  return <div className="pb-frame" data-testid="board-pins">
    <div className="pb-cork">
      <div className="pb-plaque"><span>{title}</span></div>
      <ul className="pb-grid" aria-label={`${title}: ${items.length} pins`}>
        {items.map((item, i) => <li key={item.id} className="pb-pin" style={{ ['--tilt' as string]: `${tilts[i % tilts.length]}deg`, animationDelay: `${Math.min(i, 12) * 40}ms` }} data-testid={`card-collection-${item.id}`}>
          <Link href={`/catalog/${item.category}/${item.id}`} className="pb-photo-link" aria-label={`View details for ${item.name}`} title={item.name} data-testid={`link-collection-item-${item.id}`}><ItemPhoto item={pinBoardPhoto(item)} /></Link>
        </li>)}
      </ul>
    </div>
  </div>;
}
