import { useState } from 'react';
import { Link } from 'wouter';
import { Heart } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useGetMyReferenceWishlist, useSetReferenceWishlistItem, getGetMyReferenceWishlistQueryKey } from '@workspace/api-client-react';
import { referenceItemById } from '@/lib/referenceCatalog';
import { MiniCard, referenceSections } from './ReferenceCollections';

export function useReferenceWishToggle() {
  const qc = useQueryClient();
  const mutation = useSetReferenceWishlistItem();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const set = (itemId: string, wishlisted: boolean) => {
    if (pendingId) return;
    setPendingId(itemId);
    setError('');
    mutation.mutate({ itemId, data: { wishlisted } }, {
      onSuccess: () => { void qc.invalidateQueries({ queryKey: getGetMyReferenceWishlistQueryKey() }); },
      onError: () => setError('Could not save your wish list. Please try again.'),
      onSettled: () => setPendingId(null),
    });
  };
  return { set, pendingId, error };
}

export function WishlistNav({ active }: { active: string }) {
  return <nav className="rc-nav" aria-label="My wish lists">
    <Link href="/wishlist" className={`rc-tab ${active === 'buckets' ? 'active' : ''}`} aria-current={active === 'buckets' ? 'page' : undefined}>Buckets</Link>
    {referenceSections.map(section => <Link key={section.key} href={`/wishlist/${section.key}`} className={`rc-tab ${active === section.key ? 'active' : ''}`} aria-current={active === section.key ? 'page' : undefined}>{section.key === 'pins' ? 'Pins' : section.label}</Link>)}
  </nav>;
}

export function PinWishlistPage() {
  return <ReferenceWishlistPage category="pins" />;
}

export function ReferenceWishlistPage({ category }: { category: string }) {
  if (!referenceSections.some(section => section.key === category)) {
    return <section className="surface"><h1 className="story">Wish list not found</h1><Link href="/wishlist">Back to wish lists</Link></section>;
  }
  return <><WishlistNav active={category} /><ReferenceWishlist category={category} /></>;
}

export function PinWishlist() { return <ReferenceWishlist category="pins" />; }

export function ReferenceWishlist({ category }: { category: string }) {
  const { data, isLoading, isError, refetch } = useGetMyReferenceWishlist();
  const toggle = useReferenceWishToggle();
  const label = category === 'pins' ? 'pin' : category;
  const items = (data || []).filter(e => e.category === category && e.wishlisted)
    .flatMap(e => { const item = referenceItemById.get(e.itemId); return item ? [item] : []; });
  return <section className="rc-page" aria-labelledby={`${category}-wishlist-title`} data-testid={`section-${category === 'pins' ? 'pin' : category}-wishlist`}>
    <div className="title-block"><div><div className="eyebrow">{category.toUpperCase()} YOU HOPE TO FIND</div><h2 className="story" id={`${category}-wishlist-title`}>My {label} wish list</h2></div>
      <Link href={`/catalog/${category}`} className="button-quiet">Browse {category}</Link></div>
    {isLoading ? <p role="status">Loading your {label} wish list…</p> : isError
      ? <p role="alert">Your {label} wish list could not be loaded. <button className="text-button" onClick={() => void refetch()}>Try again</button></p>
      : items.length ? <div className="rc-grid">{items.map(item => <MiniCard key={item.id} item={item}>
        <button type="button" className="button-quiet" disabled={Boolean(toggle.pendingId)} onClick={() => toggle.set(item.id, false)}>
          <Heart size={16} />{toggle.pendingId === item.id ? 'Saving…' : 'Remove from my wish list'}</button>
      </MiniCard>)}</div>
      : <p>Open an item’s page in the {category} catalog and choose “Add to my wish list” to save it here.</p>}
    {toggle.error && <p role="alert" className="form-error">{toggle.error}</p>}
  </section>;
}
