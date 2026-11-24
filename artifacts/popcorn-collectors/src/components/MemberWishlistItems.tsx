import type { ReferenceWishlistEntry } from '@workspace/api-client-react';
import { useGetReferenceCatalogAdditions } from '@workspace/api-client-react';
import { findReferenceCatalogItem } from '@/lib/referenceCatalog';
import { MiniCard } from './ReferenceCollections';
import { SellToWishlist } from './SellToWishlist';

export function MemberWishlistItems({entries,memberId,memberName,sellerId}:{entries:ReferenceWishlistEntry[];
  memberId:string;memberName:string;sellerId:string}) {
  const additions=useGetReferenceCatalogAdditions();
  const items=entries.flatMap(e=>{const item=findReferenceCatalogItem(e.itemId,additions.data);return item?[item]:[];});
  if(!items.length) return null;
  return <section aria-label="Other collectible wish list items"><h3 className="story">More from their wish list</h3>
    <div className="rc-grid">{items.map(item=><MiniCard key={item.id} item={item}>
      <SellToWishlist memberId={memberId} memberName={memberName} sellerId={sellerId} item={{kind:'reference',id:item.id,name:item.name}} />
    </MiniCard>)}</div></section>;
}
