import React, { useCallback, useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Link, useFocusEffect } from 'expo-router';
import type { Bucket } from '@workspace/api-client-react';
import { getGetMyShelfQueryKey, useGetMyShelf } from '@workspace/api-client-react';
import { AppPage } from '@/components/AppPage';
import { BrandHeader } from '@/components/BrandHeader';
import { EmptyState, ErrorState, LoadingState } from '@/components/QueryState';
import { useBucketImageSource } from '@/hooks/useBucketImage';
import { useColors } from '@/hooks/useColors';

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

export default function CollectionScreen() {
  const colors = useColors();
  const [view, setView] = useState<ShelfView>('owned');
  const shelf = useGetMyShelf({ query: { queryKey: getGetMyShelfQueryKey(), staleTime: 60_000 } });
  const refetchShelf = shelf.refetch;
  // Tab screens stay mounted, so refetch on focus to pick up state changes
  // made on the bucket detail screen (the mutation also invalidates this key).
  useFocusEffect(
    useCallback(() => {
      void refetchShelf();
    }, [refetchShelf]),
  );

  const owned = shelf.data?.owned ?? [];
  const wishlist = shelf.data?.wishlist ?? [];
  const items = view === 'owned' ? owned : wishlist;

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

  return (
    <AppPage contentStyle={styles.pageContent}>
      <BrandHeader title="My collection" subtitle="What you've gathered — and what you're hunting." />
      <View style={[styles.segmentWrap, { backgroundColor: colors.input, borderColor: colors.border }]}>
        {segment('owned', 'Collection', owned.length)}
        {segment('wishlist', 'Wishlist', wishlist.length)}
      </View>
      {shelf.isPending ? (
        <LoadingState label="Opening your collection…" />
      ) : shelf.isError ? (
        <ErrorState onRetry={() => void shelf.refetch()} />
      ) : items.length === 0 ? (
        view === 'owned' ? (
          <EmptyState
            title="Nothing in your collection yet"
            detail="Browse the catalog and tap “Add to my collection” on any design you own."
          />
        ) : (
          <EmptyState
            title="Your wishlist is empty"
            detail="Tap “Add to wishlist” on a bucket page to track the designs you're hunting."
          />
        )
      ) : (
        <View style={styles.grid}>
          {items.map((item) => (
            <CollectionCard key={item.id} bucket={item} />
          ))}
        </View>
      )}
    </AppPage>
  );
}

const styles = StyleSheet.create({
  pageContent: { gap: 15 },
  segmentWrap: { flexDirection: 'row', borderWidth: 1, borderRadius: 15, padding: 4, gap: 4 },
  segmentButton: { flex: 1, minHeight: 42, borderRadius: 11, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  segmentLabel: { fontSize: 13, fontWeight: '700' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingBottom: 12 },
  gridCard: { width: '48%', overflow: 'hidden', borderWidth: 1, borderRadius: 18 },
  imageFrame: { width: '100%', height: 148, padding: 8, alignItems: 'center', justifyContent: 'center' },
  image: { width: '100%', height: '100%' },
  imageFallback: { fontSize: 9, letterSpacing: 1.2, fontWeight: '700', textAlign: 'center' },
  copy: { paddingHorizontal: 11, paddingVertical: 10, gap: 4 },
  name: { fontSize: 13, lineHeight: 17, fontWeight: '700' },
  meta: { fontSize: 10, lineHeight: 14 },
});
