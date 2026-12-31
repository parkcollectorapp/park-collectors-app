import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  getGetMyReferenceCollectionQueryKey,
  getGetMyReferenceWishlistQueryKey,
  useGetMyReferenceCollection,
  useGetMyReferenceWishlist,
  useSetReferenceCollectionItem,
  useSetReferenceWishlistItem,
} from '@workspace/api-client-react';

/**
 * Reference-catalog member state: the same separate collection/wishlist
 * endpoints the website uses (PUT /collectors/reference-collection/:itemId
 * and /collectors/reference-wishlist/:itemId). These hooks mirror the
 * website's useReferenceToggle / useReferenceWishToggle — one save at a
 * time, per-item collection errors, and query invalidation on success.
 */
export function useReferenceCollection() {
  return useGetMyReferenceCollection({
    query: { queryKey: getGetMyReferenceCollectionQueryKey(), staleTime: 60_000 },
  });
}

export function useReferenceWishlist() {
  return useGetMyReferenceWishlist({
    query: { queryKey: getGetMyReferenceWishlistQueryKey(), staleTime: 60_000 },
  });
}

export function useReferenceToggles() {
  const queryClient = useQueryClient();
  const collectionMutation = useSetReferenceCollectionItem();
  const wishlistMutation = useSetReferenceWishlistItem();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const setOwned = (itemId: string, owned: boolean) => {
    if (pendingId) return;
    setPendingId(itemId);
    setErrors((current) => ({ ...current, [itemId]: '' }));
    collectionMutation.mutate(
      { itemId, data: { owned } },
      {
        onSuccess: () => {
          void queryClient.invalidateQueries({ queryKey: getGetMyReferenceCollectionQueryKey() });
        },
        onError: () => {
          setErrors((current) => ({ ...current, [itemId]: 'That change didn’t save. Please try again.' }));
        },
        onSettled: () => setPendingId(null),
      },
    );
  };

  const setWishlisted = (itemId: string, wishlisted: boolean) => {
    if (pendingId) return;
    setPendingId(itemId);
    setErrors((current) => ({ ...current, [itemId]: '' }));
    wishlistMutation.mutate(
      { itemId, data: { wishlisted } },
      {
        onSuccess: () => {
          void queryClient.invalidateQueries({ queryKey: getGetMyReferenceWishlistQueryKey() });
        },
        onError: () => {
          setErrors((current) => ({ ...current, [itemId]: 'That change didn’t save. Please try again.' }));
        },
        onSettled: () => setPendingId(null),
      },
    );
  };

  return { setOwned, setWishlisted, pendingId, errors };
}
