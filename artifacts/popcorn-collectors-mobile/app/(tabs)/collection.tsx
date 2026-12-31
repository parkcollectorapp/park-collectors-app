import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Link, useFocusEffect } from 'expo-router';
import type { Bucket } from '@workspace/api-client-react';
import {
  getGetMyShelfQueryKey,
  getGetReferenceCatalogAdditionsQueryKey,
  useGetMyShelf,
  useGetReferenceCatalogAdditions,
} from '@workspace/api-client-react';
import { AppPage } from '@/components/AppPage';
import { BrandHeader } from '@/components/BrandHeader';
import { EmptyState, ErrorState, LoadingState } from '@/components/QueryState';
import { useBucketImageSource } from '@/hooks/useBucketImage';
import { useColors } from '@/hooks/useColors';
import { useReferenceCollection, useReferenceWishlist } from '@/hooks/useReferenceState';
import {
  findReferenceCatalogItem,
  referenceSections,
  type ReferenceCatalogItem,
} from '@/lib/referenceCatalog';

type ShelfView = 'owned' | 'wishlist';

function CollectionCard({ bucket }: { bucket: Bucket }) {
  const colors = useColors();
  const imageSource = useBucketImageSource(bucket.imageUrl);
  const [imageFailed, setImageFailed] = useState(false);
  useEffect(() => {
    setImageFailed(false);
  }, [bucket.id]);
  const location = [bucket.park, bucket.destination].filter(Boolean).join(' · ');

  return (
    <Link href={{ pathname: '/bucket/[id]', params: { id: bucket.id } }} asChild>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`View ${bucket.name}`}
        testID={`collection-card-${bucket.id}`}
        style={({ pressed }) => [
          styles.gridCard,
          {
            backgroundColor: colors.card,
            borderColor: colors.border,
            opacity: pressed ? 0.84 : 1,
            transform: [{ scale: pressed ? 0.985 : 1 }],
          },
        ]}
      >
        <View style={[styles.imageFrame, { backgroundColor: '#101127' }]}>
          {imageSource && !imageFailed ? (
            <Image source={imageSource} style={styles.image} resizeMode="contain" onError={() => setImageFailed(true)} />
          ) : (
            <Text style={[styles.imageFallback, { color: colors.primary }]}>THE PARK COLLECTORS</Text>
          )}
        </View>
        <View style={styles.copy}>
          <Text style={[styles.name, { color: colors.foreground }]} numberOfLines={2}>
            {bucket.name}
          </Text>
          <Text style={[styles.meta, { color: colors.mutedForeground }]} numberOfLines={1}>
            {location || 'Park release'} · {bucket.year}
          </Text>
        </View>
      </Pressable>
    </Link>
  );
}

function ReferenceShelfCard({ item }: { item: ReferenceCatalogItem }) {
  const colors = useColors();
  const imageSource = useBucketImageSource(item.imageUrl);
  const [imageFailed, setImageFailed] = useState(false);
  useEffect(() => {
    setImageFailed(false);
  }, [item.id]);
  const meta = [item.year ? String(item.year) : null, item.resorts.length ? item.resorts.join(', ') : null]
    .filter(Boolean)
    .join(' · ');

  return (
    <Link
      href={{ pathname: '/reference/[category]/[itemId]', params: { category: item.category, itemId: item.id } }}
      asChild
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`View ${item.name}`}
        testID={`collection-reference-card-${item.id}`}
        style={({ pressed }) => [
          styles.gridCard,
          {
            backgroundColor: colors.card,
            borderColor: colors.border,
            opacity: pressed ? 0.84 : 1,
            transform: [{ scale: pressed ? 0.985 : 1 }],
          },
        ]}
      >
        <View style={[styles.imageFrame, { backgroundColor: '#101127' }]}>
          {imageSource && !imageFailed ? (
            <Image source={imageSource} style={styles.image} resizeMode="contain" onError={() => setImageFailed(true)} />
          ) : (
            <Text style={[styles.imageFallback, { color: colors.primary }]}>THE PARK COLLECTORS</Text>
          )}
        </View>
        <View style={styles.copy}>
          <Text style={[styles.name, { color: colors.foreground }]} numberOfLines={2}>
            {item.name}
          </Text>
          {meta ? (
            <Text style={[styles.meta, { color: colors.mutedForeground }]} numberOfLines={1}>
              {meta}
            </Text>
          ) : null}
        </View>
      </Pressable>
    </Link>
  );
}

export default function CollectionScreen() {
  const colors = useColors();
  const [view, setView] = useState<ShelfView>('owned');
  const shelf = useGetMyShelf({ query: { queryKey: getGetMyShelfQueryKey(), staleTime: 60_000 } });
  const refCollection = useReferenceCollection();
  const refWishlist = useReferenceWishlist();
  const additions = useGetReferenceCatalogAdditions({
    query: { queryKey: getGetReferenceCatalogAdditionsQueryKey(), staleTime: 60_000 },
  });
  const refetchShelf = shelf.refetch;
  const refetchRefCollection = refCollection.refetch;
  const refetchRefWishlist = refWishlist.refetch;
  // Tab screens stay mounted, so refetch on focus to pick up state changes
  // made on the detail screens (the mutations also invalidate these keys).
  useFocusEffect(
    useCallback(() => {
      void refetchShelf();
      void refetchRefCollection();
      void refetchRefWishlist();
    }, [refetchShelf, refetchRefCollection, refetchRefWishlist]),
  );

  const owned = shelf.data?.owned ?? [];
  const wishlist = shelf.data?.wishlist ?? [];
  const items = view === 'owned' ? owned : wishlist;

  // Reference shelves, grouped in the website's collection-section order and
  // resolved against the merged catalog, exactly like its per-category pages.
  const referenceGroups = useMemo(() => {
    const entries =
      view === 'owned'
        ? (refCollection.data ?? []).filter((entry) => entry.owned)
        : (refWishlist.data ?? []).filter((entry) => entry.wishlisted);
    return referenceSections
      .map((section) => ({
        section,
        items: entries
          .filter((entry) => entry.category === section.key)
          .map((entry) => findReferenceCatalogItem(entry.itemId, additions.data))
          .filter((item): item is ReferenceCatalogItem => Boolean(item)),
      }))
      .filter((group) => group.items.length > 0);
  }, [view, refCollection.data, refWishlist.data, additions.data]);
  const referenceCount = referenceGroups.reduce((total, group) => total + group.items.length, 0);
  const ownedRefTotal = refCollection.data?.length ?? 0;
  const wishlistRefTotal = refWishlist.data?.length ?? 0;

  const segment = (value: ShelfView, label: string, count: number) => {
    const active = view === value;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected: active }}
        testID={`collection-view-${value}`}
        onPress={() => setView(value)}
        style={[
          styles.segmentButton,
          active
            ? { backgroundColor: colors.primary }
            : { backgroundColor: 'transparent' },
        ]}
      >
        <Text
          style={[
            styles.segmentLabel,
            { color: active ? colors.primaryForeground : colors.mutedForeground },
          ]}
        >
          {label} · {count.toLocaleString()}
        </Text>
      </Pressable>
    );
  };

  const isEmpty = items.length === 0 && referenceCount === 0;

  return (
    <AppPage contentStyle={styles.pageContent}>
      <BrandHeader title="My collection" subtitle="What you've gathered — and what you're hunting." />
      <View style={[styles.segmentWrap, { backgroundColor: colors.input, borderColor: colors.border }]}>
        {segment('owned', 'Collection', owned.length + ownedRefTotal)}
        {segment('wishlist', 'Wishlist', wishlist.length + wishlistRefTotal)}
      </View>
      {shelf.isPending ? (
        <LoadingState label="Opening your collection…" />
      ) : shelf.isError ? (
        <ErrorState onRetry={() => void shelf.refetch()} />
      ) : isEmpty ? (
        view === 'owned' ? (
          <EmptyState
            title="Nothing in your collection yet"
            detail="Browse the catalog and tap “Add to my collection” on any design you own."
          />
        ) : (
          <EmptyState
            title="Your wishlist is empty"
            detail="Tap “Add to wishlist” on a catalog page to track the pieces you're hunting."
          />
        )
      ) : (
        <>
          {items.length > 0 ? (
            <>
              {referenceCount > 0 ? (
                <Text style={[styles.sectionTitle, { color: colors.foreground }]}>
                  Buckets · {items.length.toLocaleString()}
                </Text>
              ) : null}
              <View style={styles.grid}>
                {items.map((item) => (
                  <CollectionCard key={item.id} bucket={item} />
                ))}
              </View>
            </>
          ) : null}
          {referenceGroups.map((group) => (
            <View key={group.section.key} style={styles.section}>
              <Text style={[styles.sectionTitle, { color: colors.foreground }]}>
                {view === 'owned' ? group.section.collectionTitle : group.section.wishlistTitle} ·{' '}
                {group.items.length.toLocaleString()}
              </Text>
              <View style={styles.grid}>
                {group.items.map((item) => (
                  <ReferenceShelfCard key={item.id} item={item} />
                ))}
              </View>
            </View>
          ))}
          {refCollection.isError || refWishlist.isError ? (
            <Pressable
              accessibilityRole="button"
              testID="collection-reference-retry"
              onPress={() => {
                void refCollection.refetch();
                void refWishlist.refetch();
              }}
            >
              <Text style={[styles.note, { color: colors.mutedForeground }]}>
                Your pins, sippers, and other collections couldn’t load. Tap to try again.
              </Text>
            </Pressable>
          ) : null}
        </>
      )}
    </AppPage>
  );
}

const styles = StyleSheet.create({
  pageContent: { gap: 15 },
  segmentWrap: { flexDirection: 'row', borderWidth: 1, borderRadius: 15, padding: 4, gap: 4 },
  segmentButton: { flex: 1, minHeight: 42, borderRadius: 11, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  segmentLabel: { fontSize: 13, fontWeight: '700' },
  section: { gap: 12 },
  sectionTitle: { fontFamily: 'Georgia', fontSize: 18, paddingHorizontal: 2 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingBottom: 12 },
  gridCard: { width: '48%', overflow: 'hidden', borderWidth: 1, borderRadius: 18 },
  imageFrame: { width: '100%', height: 148, padding: 8, alignItems: 'center', justifyContent: 'center' },
  image: { width: '100%', height: '100%' },
  imageFallback: { fontSize: 9, letterSpacing: 1.2, fontWeight: '700', textAlign: 'center' },
  copy: { paddingHorizontal: 11, paddingVertical: 10, gap: 4 },
  name: { fontSize: 13, lineHeight: 17, fontWeight: '700' },
  meta: { fontSize: 10, lineHeight: 14 },
  note: { fontSize: 11, lineHeight: 16, textAlign: 'center', paddingBottom: 8 },
});
