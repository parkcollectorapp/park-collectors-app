import { useState } from 'react';
import { Link } from 'wouter';
import { Heart } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useGetMyReferenceWishlist, useSetReferenceWishlistItem, getGetMyReferenceWishlistQueryKey } from '@workspace/api-client-react';
import { referenceItemById } from '@/lib/referenceCatalog';
import { MiniCard } from './ReferenceCollections';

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

export function WishlistNav({ active }: { active: 'buckets' | 'pins' }) {
  return <nav className="rc-nav" aria-label="My wish lists">
    <Link href="/wishlist" className={`rc-tab ${active === 'buckets' ? 'active' : ''}`} aria-current={active === 'buckets' ? 'page' : undefined}>Buckets</Link>
    <Link href="/wishlist/pins" className={`rc-tab ${active === 'pins' ? 'active' : ''}`} aria-current={active === 'pins' ? 'page' : undefined}>Pins</Link>
  </nav>;
}

export function PinWishlistPage() {
  return <><WishlistNav active="pins" /><PinWishlist /></>;
}

export function PinWishlist() {
  const { data, isLoading, isError, refetch } = useGetMyReferenceWishlist();
  const toggle = useReferenceWishToggle();
  const items = (data || []).filter(e => e.category === 'pins' && e.wishlisted)
    .flatMap(e => { const item = referenceItemById.get(e.itemId); return item ? [item] : []; });
  return <section className="rc-page" aria-labelledby="pin-wishlist-title" data-testid="section-pin-wishlist">
    <div className="title-block"><div><div className="eyebrow">PINS YOU HOPE TO FIND</div><h2 className="story" id="pin-wishlist-title">My pin wish list</h2></div>
      <Link href="/catalog/pins" className="button-quiet">Browse pins</Link></div>
    {isLoading ? <p role="status">Loading your pin wish list…</p> : isError
      ? <p role="alert">Your pin wish list could not be loaded. <button className="text-button" onClick={() => void refetch()}>Try again</button></p>
      : items.length ? <div className="rc-grid">{items.map(item => <MiniCard key={item.id} item={item}>
        <button type="button" className="button-quiet" disabled={Boolean(toggle.pendingId)} onClick={() => toggle.set(item.id, false)}>
          <Heart size={16} />{toggle.pendingId === item.id ? 'Saving…' : 'Remove from my wish list'}</button>
      </MiniCard>)}</div>
      : <p>Open a pin’s page in the Pins catalog and choose “Add to my wish list” to save it here.</p>}
    {toggle.error && <p role="alert" className="form-error">{toggle.error}</p>}
  </section>;
}
