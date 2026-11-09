import './_group.css';
import { Check } from 'lucide-react';
const pinNames: [string,string][] = [['maleficent','Maleficent Floral Villains Pin'],['evil-queen','Evil Queen Floral Villains Pin'],['ursula','Ursula Floral Villains Pin'],['hades','Hades Floral Villains Pin'],['yzma','Yzma Floral Villains Pin'],['dr-facilier','Dr. Facilier Floral Villains Pin']];
type Item = { id: string; category: string; name: string; year: number | null; resorts: string[]; imageUrl?: string };
const items: Item[] = pinNames.map(([id,name]) => ({ id, category:'pins', name, year:2024, resorts:[], imageUrl:`${import.meta.env.BASE_URL.replace(/\/$/, "")}/images/pins/${id}.jpg` }));
const Link = ({ href, ...p }: { href: string } & React.AnchorHTMLAttributes<HTMLAnchorElement>) => <a href={href} onClick={e => e.preventDefault()} {...p} />;
function ItemPhoto({ item }: { item: Item }) { return <div className="ref-photo"><img src={item.imageUrl} alt={item.name} /></div>; }

function MiniCard({ item, children }: { item: Item; children?: React.ReactNode }) {
  return <article className="rc-card surface"><Link href="#" className="ref-photo-link"><ItemPhoto item={item} /></Link>
    <div className="rc-card-body"><span className="ref-year">{item.year}</span><Link href="#" className="rc-card-title story">{item.name}</Link>{children}</div></article>;
}
export function Current() {
  return <div className="pc-root"><div className="title-block"><div className="eyebrow">YOUR PRIVATE CABINET</div><h1 className="story">Pin Board</h1></div>
    <p className="rc-count">{items.length} pieces collected</p>
    <div className="rc-grid">{items.map(item => <MiniCard key={item.id} item={item}><button type="button" className="icon-action selected"><Check size={15} /> Remove</button></MiniCard>)}</div></div>;
}
