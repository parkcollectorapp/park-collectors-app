import { useMemo, useState } from 'react';
import { Link } from 'wouter';
import { Heart } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useGetMyShelf, useGetMyReferenceWishlist, useGetReferenceCatalogAdditions, useSetReferenceWishlistItem, getGetMyReferenceWishlistQueryKey } from '@workspace/api-client-react';
import { findReferenceCatalogItem, referenceCatalogWithAdditions } from '@/lib/referenceCatalog';
import { collectorCategoryCoverImages, wishlistCounts, type CollectorCategory } from '@/lib/collectorCategories';
import { CategorySelector } from './CategorySelector';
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
  const shelf = useGetMyShelf();
  const ref = useGetMyReferenceWishlist();
  const additions = useGetReferenceCatalogAdditions();
  const status = shelf.isError || ref.isError ? 'error' : shelf.isLoading || ref.isLoading ? 'loading' : 'ready';
  const counts = status === 'ready' ? wishlistCounts((shelf.data?.wishlist ?? []).map(b => b.id), ref.data ?? [], id => findReferenceCatalogItem(id, additions.data)) : undefined;
  const referenceItems = useMemo(() => referenceCatalogWithAdditions(additions.data), [additions.data]);
  const images = collectorCategoryCoverImages(shelf.data?.wishlist, referenceItems);
  return <CategorySelector label="My wish lists" testPrefix="wishlist" active={active as CollectorCategory} counts={counts} status={status}
    images={images}
    hrefFor={key => key === 'buckets' ? '/wishlist' : `/wishlist/${key}`}
    onRetry={() => { if (shelf.isError) void shelf.refetch(); if (ref.isError) void ref.refetch(); }} />;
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
  const additions = useGetReferenceCatalogAdditions();
  const toggle = useReferenceWishToggle();
  const label = category === 'pins' ? 'pin' : category;
  const items = (data || []).filter(e => e.category === category && e.wishlisted)
    .flatMap(e => { const item = findReferenceCatalogItem(e.itemId, additions.data); return item ? [item] : []; });
  return <section className="rc-page" aria-labelledby={`${category}-wishlist-title`} data-testid={`section-${category === 'pins' ? 'pin' : category}-wishlist`}>
    <div className="title-block"><div><div className="eyebrow">{category.toUpperCase()} YOU HOPE TO FIND</div><h2 className="story" id={`${category}-wishlist-title`}>My {label} wish list</h2></div>
      <Link href={`/catalog/${category}`} className="button-quiet">Browse {category}</Link></div>
    {isLoading ? <p role="status">Loading your {label} wish list…</p> : isError
      ? <p role="alert">Your {label} wish list could not be loaded. <button className="text-button" onClick={() => void refetch()}>Try again</button></p>
      : items.length ? <div className="rc-grid">{items.map(item => <MiniCard key={item.id} item={item}>
        <button type="button" className="button-quiet" disabled={Boolean(toggle.pendingId)} onClick={() => toggle.set(item.id, false)}>
          <Heart size={16} />{toggle.pendingId === item.id ? 'Saving…' : 'Remove from my wish list'}</button>
      </MiniCard>)}</div>
      : <div className="empty-panel" data-testid="empty-wishlist"><p>Nothing saved in this wish list yet. Open an item’s page in the {category} catalog and choose “Add to my wish list” to save it here.</p></div>}
    {toggle.error && <p role="alert" className="form-error">{toggle.error}</p>}
  </section>;
}
