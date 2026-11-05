import { Check, Heart, Plus } from 'lucide-react';
import {
  useGetMyReferenceCollection, useGetMyReferenceWishlist,
  getGetMyReferenceCollectionQueryKey, getGetMyReferenceWishlistQueryKey,
} from '@workspace/api-client-react';
import { useReferenceToggle } from './ReferenceCollections';
import { useReferenceWishToggle } from './ReferenceWishlist';
import { CatalogMarketplaceEntry } from './BucketMarketplaceEntry';
import { referenceSalePath } from '@/lib/catalogSale';

/** Same persisted member state on catalog cards, release cards, and item pages. */
export function ReferenceItemActions({ itemId }: { itemId: string }) {
  const collection = useGetMyReferenceCollection({ query: { queryKey: getGetMyReferenceCollectionQueryKey() } });
  const wishlist = useGetMyReferenceWishlist({ query: { queryKey: getGetMyReferenceWishlistQueryKey() } });
  const ownToggle = useReferenceToggle();
  const wishToggle = useReferenceWishToggle();
  const owned = Boolean(collection.data?.some(entry => entry.itemId === itemId && entry.owned));
  const wished = Boolean(wishlist.data?.some(entry => entry.itemId === itemId && entry.wishlisted));
  return <div className="reference-item-actions" data-testid={`actions-reference-${itemId}`}>
    {collection.isError ? <p role="alert">Collection unavailable. <button type="button" className="text-button" onClick={() => void collection.refetch()}>Try again</button></p>
      : <button type="button" className={owned ? 'button-quiet' : 'button-gold'}
        disabled={collection.isLoading || Boolean(ownToggle.pendingId)}
        onClick={() => ownToggle.set(itemId, !owned)}>
        {owned ? <Check size={16} /> : <Plus size={16} />}
        {collection.isLoading ? 'Loading collection…' : ownToggle.pendingId ? 'Saving…' : owned ? 'In my collection · Remove' : 'Add to my collection'}
      </button>}
    <CatalogMarketplaceEntry path={referenceSalePath(itemId)} />
    {wishlist.isError ? <p role="alert">Wish list unavailable. <button type="button" className="text-button" onClick={() => void wishlist.refetch()}>Try again</button></p>
      : <button type="button" className="button-quiet"
        disabled={wishlist.isLoading || Boolean(wishToggle.pendingId)}
        onClick={() => wishToggle.set(itemId, !wished)}>
        <Heart size={16} fill={wished ? 'currentColor' : 'none'} />
        {wishlist.isLoading ? 'Loading wish list…' : wishToggle.pendingId ? 'Saving…' : wished ? 'On my wish list · Remove' : 'Add to my wish list'}
      </button>}
    {ownToggle.errors[itemId] && <p role="alert" className="form-error">{ownToggle.errors[itemId]}</p>}
    {wishToggle.error && <p role="alert" className="form-error">{wishToggle.error}</p>}
  </div>;
}
