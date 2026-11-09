import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Heart, LockKeyhole, TicketCheck } from 'lucide-react';
import type { Bucket } from '@workspace/api-client-react';
import './collector-rankings.css';

type TabKey = 'wishlist' | 'collection';

export function ProfileShelfTabs({ profileId, owned, wishlist, renderBucket, renderWishlistBucket, wishlistExtras, extraWishlistCount=0, isOwn = false, canViewCollection = true, canViewWishlist = true }: {
  profileId: string; owned: Bucket[]; wishlist: Bucket[]; renderBucket: (bucket: Bucket) => ReactNode; isOwn?: boolean;
  renderWishlistBucket?: (bucket:Bucket)=>ReactNode; wishlistExtras?: ReactNode; extraWishlistCount?:number;
  canViewCollection?: boolean; canViewWishlist?: boolean;
}) {
  const [tab, setTab] = useState<TabKey>('wishlist');
  useEffect(() => { setTab('wishlist'); }, [profileId]);
  const refs = useRef<Record<TabKey, HTMLButtonElement | null>>({ wishlist: null, collection: null });
  const tabs: Array<[TabKey, string, number | null]> = [['wishlist', 'ISO / Wish List', canViewWishlist ? wishlist.length+extraWishlistCount : null], ['collection', 'Collection', canViewCollection ? owned.length : null]];
  const onKey = (e: KeyboardEvent) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    const next: TabKey = e.key === 'Home' ? 'wishlist' : e.key === 'End' ? 'collection' : tab === 'wishlist' ? 'collection' : 'wishlist';
    setTab(next); refs.current[next]?.focus();
  };
  const list = tab === 'wishlist' ? wishlist : owned;
  const visible = tab === 'wishlist' ? canViewWishlist : canViewCollection;
  return <section className="shelf-tabs" data-testid="profile-shelf-tabs">
    {isOwn && <p className="shelf-own-note"><LockKeyhole size={14} aria-hidden="true" /> You can always see your own shelf. Wishlist privacy and collection sharing are controlled separately in Account & privacy.</p>}
    <div className="shelf-tablist" role="tablist" aria-label="Collector shelf" onKeyDown={onKey}>
      {tabs.map(([key, label, count]) => <button key={key} ref={el => { refs.current[key] = el; }} type="button" role="tab" id={`shelf-tab-${key}`} aria-selected={tab === key} aria-controls={`shelf-panel-${key}`} tabIndex={tab === key ? 0 : -1} className={`shelf-tab ${tab === key ? 'shelf-tab-active' : ''}`} onClick={() => setTab(key)} data-testid={`tab-${key}`}>
        {key === 'wishlist' ? <Heart size={15} aria-hidden="true" /> : <TicketCheck size={15} aria-hidden="true" />}<span>{label}</span><span className="shelf-tab-count">{count === null ? <LockKeyhole size={13} aria-label="Private" /> : count}</span>
      </button>)}
    </div>
    <div role="tabpanel" id={`shelf-panel-${tab}`} aria-labelledby={`shelf-tab-${tab}`} className="shelf-panel" data-testid={`panel-${tab}`}>
      {!visible ? <div className="empty-panel"><LockKeyhole size={25} /><h3 className="story">{tab === 'wishlist' ? 'Wish list is private' : 'Collection details are private'}</h3><p>This member has not shared their {tab === 'wishlist' ? 'wish list' : 'individual collection'}.</p></div> : list.length ? <div className="bucket-grid">{list.map(b => <div key={b.id}>{tab==='wishlist'&&renderWishlistBucket?renderWishlistBucket(b):renderBucket(b)}</div>)}</div> : !(tab==='wishlist'&&extraWishlistCount) && <div className="empty-panel"><div className="empty-icon">{tab === 'wishlist' ? <Heart size={25} /> : <TicketCheck size={25} />}</div><h3 className="story">{tab === 'wishlist' ? 'Nothing in search of yet' : 'No collected pieces to show'}</h3><p>{tab === 'wishlist' ? 'No ISO or wish list pieces have been added.' : 'No owned pieces have been added to this cabinet.'}</p></div>}
      {tab==='wishlist'&&visible&&wishlistExtras}
    </div>
  </section>;
}
