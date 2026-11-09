import type { ReactNode } from 'react';
import './_group.css';
import { Check } from 'lucide-react';
const pinNames: [string,string][] = [['maleficent','Maleficent Floral Villains Pin'],['evil-queen','Evil Queen Floral Villains Pin'],['ursula','Ursula Floral Villains Pin'],['hades','Hades Floral Villains Pin'],['yzma','Yzma Floral Villains Pin'],['dr-facilier','Dr. Facilier Floral Villains Pin']];
type Item = { id: string; category: string; name: string; year: number | null; resorts: string[]; imageUrl?: string };
const items: Item[] = pinNames.map(([id,name]) => ({ id, category:'pins', name, year:2024, resorts:[], imageUrl:`${import.meta.env.BASE_URL.replace(/\/$/, "")}/images/pins/${id}.jpg` }));
const Link = ({ href, ...p }: { href: string } & React.AnchorHTMLAttributes<HTMLAnchorElement>) => <a href={href} onClick={e => e.preventDefault()} {...p} />;
function ItemPhoto({ item }: { item: Item }) { return <div className="ref-photo"><img src={item.imageUrl} alt={item.name} /></div>; }
type ReferenceCatalogItem = Item;

const tilts = [-2.5, 1.8, -1, 2.6, -1.8, 0.8, 2.2, -2.8];

/** Presentational cork board for pins. `renderControls` adds owner-only actions per pin. */
export function PinBoard({ items, title = 'Pin Board', renderControls }: { items: ReferenceCatalogItem[]; title?: string; renderControls?: (item: ReferenceCatalogItem) => ReactNode }) {
  return <div className="pb-frame" data-testid="board-pins">
    <div className="pb-cork">
      <div className="pb-plaque"><span>{title}</span></div>
      <ul className="pb-grid" aria-label={`${title}: ${items.length} pins`}>
        {items.map((item, i) => <li key={item.id} className="pb-pin" style={{ ['--tilt' as string]: `${tilts[i % tilts.length]}deg`, animationDelay: `${Math.min(i, 12) * 40}ms` }} data-testid={`card-collection-${item.id}`}>
          <span className={`pb-tack ${i % 3 === 1 ? 'alt' : ''}`} aria-hidden="true" />
          <Link href={`/catalog/${item.category}/${item.id}`} className="pb-photo-link" aria-label={`View details for ${item.name}`}><ItemPhoto item={item} /></Link>
          <div className="pb-tag">
            <Link href={`/catalog/${item.category}/${item.id}`} className="pb-name" data-testid={`link-collection-item-${item.id}`}>{item.name}</Link>
            {(item.year || item.resorts.length > 0) && <span className="pb-meta">{item.year}{item.year && item.resorts.length ? ' · ' : ''}{item.resorts.join(', ')}</span>}
            {renderControls?.(item)}
          </div>
        </li>)}
      </ul>
    </div>
  </div>;
}

export function CorkBoard() {
  return <div className="pc-root"><div className="title-block"><div className="eyebrow">YOUR PRIVATE CABINET</div><h1 className="story">Pin Board</h1></div>
    <p className="rc-count">{items.length} pieces collected</p>
    <PinBoard items={items} title="My Pin Board" renderControls={item => <>
      <button type="button" className="pb-remove" disabled={item.id === 'hades'}><Check size={13} /> {item.id === 'hades' ? 'Removing…' : 'Remove'}</button>
      {item.id === 'yzma' && <p className="pb-error" role="alert">Could not save this change. Please try again.</p>}</>} /></div>;
}
