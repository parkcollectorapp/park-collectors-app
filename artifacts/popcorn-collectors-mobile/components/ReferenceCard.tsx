import React, { useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Link } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useBucketImageSource } from '@/hooks/useBucketImage';
import { useColors } from '@/hooks/useColors';
import { useReferenceCollection, useReferenceToggles, useReferenceWishlist } from '@/hooks/useReferenceState';
import {
  collectorCategoryLabel,
  isReferenceItemNewRelease,
  isReferenceItemUpcoming,
  referenceCardAvailability,
  type ReferenceCatalogItem,
} from '@/lib/referenceCatalog';

/**
 * Catalog card for a reference-catalog item (pins, sippers, Loungefly, ears,
 * medallions, ice cream buckets) — the website's ReferenceCard facts with
 * the same collect/wishlist toggles it carries, in the app's BucketCard
 * styling.
 */
export function ReferenceCard({ item }: { item: ReferenceCatalogItem }) {
  const colors = useColors();
  const imageSource = useBucketImageSource(item.imageUrl);
  const [imageFailed, setImageFailed] = useState(false);
  useEffect(() => {
    setImageFailed(false);
  }, [item.id]);

  const collection = useReferenceCollection();
  const wishlist = useReferenceWishlist();
  const toggles = useReferenceToggles();
  const owned = Boolean(collection.data?.some((entry) => entry.itemId === item.id && entry.owned));
  const wished = Boolean(wishlist.data?.some((entry) => entry.itemId === item.id && entry.wishlisted));
  const newRelease = isReferenceItemNewRelease(item);
  const upcoming = isReferenceItemUpcoming(item);
  const meta = [
    collectorCategoryLabel(item.category),
    item.year ? String(item.year) : null,
    item.resorts.length ? item.resorts.join(', ') : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const saving = toggles.pendingId === item.id;
  const toggleDisabled = saving || collection.isPending || wishlist.isPending;

  return (
    <View
      testID={`reference-card-${item.id}`}
      style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}
    >
      <Link href={{ pathname: '/reference/[category]/[itemId]', params: { category: item.category, itemId: item.id } }} asChild>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`View ${item.name}`}
          style={({ pressed }) => [{ opacity: pressed ? 0.84 : 1 }]}
        >
          <View style={[styles.imageFrame, { backgroundColor: '#101127' }]}>
            {imageSource && !imageFailed ? (
              <Image source={imageSource} style={styles.image} resizeMode="contain" onError={() => setImageFailed(true)} />
            ) : (
              <Text style={[styles.imageFallback, { color: colors.primary }]}>THE PARK COLLECTORS</Text>
            )}
          </View>
          <View style={styles.copy}>
            <View style={styles.titleRow}>
              <Text style={[styles.meta, { color: colors.mutedForeground }]} numberOfLines={1}>
                {meta}
              </Text>
              {newRelease ? (
                <Text style={[styles.badge, { color: colors.primary }]}>
                  {upcoming ? 'NEW · ANNOUNCED' : 'NEW RELEASE'}
                </Text>
              ) : null}
            </View>
            <Text style={[styles.name, { color: colors.foreground }]} numberOfLines={2}>
              {item.name}
            </Text>
            {item.location ? (
              <Text style={[styles.meta, { color: colors.mutedForeground }]} numberOfLines={1}>
                {item.location}
              </Text>
            ) : null}
            <View style={styles.facts}>
              <View style={styles.fact}>
                <Text style={[styles.factLabel, { color: colors.mutedForeground }]}>AVAILABILITY</Text>
                <Text style={[styles.factValue, { color: colors.foreground }]} numberOfLines={2}>
                  {referenceCardAvailability(item)}
                </Text>
              </View>
              <View style={styles.fact}>
                <Text style={[styles.factLabel, { color: colors.mutedForeground }]}>REPORTED PRICE</Text>
                <Text style={[styles.factValue, { color: colors.foreground }]} numberOfLines={1}>
                  {item.price ?? 'Not supplied by source'}
                </Text>
              </View>
            </View>
            {item.imageCredit ? (
              <Text style={[styles.credit, { color: colors.mutedForeground }]} numberOfLines={1}>
                Photo: {item.imageCredit}
              </Text>
            ) : null}
          </View>
        </Pressable>
      </Link>
      <View style={[styles.actions, { borderTopColor: colors.border }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={owned ? 'Remove from collection' : 'Add to collection'}
          testID={`reference-add-collection-${item.id}`}
          disabled={toggleDisabled}
          onPress={() => toggles.setOwned(item.id, !owned)}
          style={({ pressed }) => [
            styles.actionButton,
            owned
              ? { backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1 }
              : { backgroundColor: colors.primary },
            { opacity: pressed || saving ? 0.78 : 1 },
          ]}
        >
          <Ionicons
            name={owned ? 'checkmark-circle' : 'add-circle-outline'}
            size={16}
            color={owned ? colors.primary : colors.primaryForeground}
          />
          <Text
            style={[styles.actionLabel, { color: owned ? colors.foreground : colors.primaryForeground }]}
            numberOfLines={1}
          >
            {owned ? 'In your collection' : 'Add to my collection'}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={wished ? 'Remove from wishlist' : 'Add to wishlist'}
          testID={`reference-add-wishlist-${item.id}`}
          disabled={toggleDisabled}
          onPress={() => toggles.setWishlisted(item.id, !wished)}
          style={({ pressed }) => [
            styles.actionButton,
            { backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1 },
            { opacity: pressed || saving ? 0.78 : 1 },
          ]}
        >
          <Ionicons name={wished ? 'heart' : 'heart-outline'} size={16} color={colors.primary} />
          <Text style={[styles.actionLabel, { color: colors.foreground }]} numberOfLines={1}>
            {wished ? 'On my wishlist' : 'Add to wishlist'}
          </Text>
        </Pressable>
      </View>
      {toggles.errors[item.id] ? (
        <Text style={[styles.errorNote, { color: colors.destructive }]}>{toggles.errors[item.id]}</Text>
      ) : null}
      {collection.isError || wishlist.isError ? (
        <Text style={[styles.errorNote, { color: colors.mutedForeground }]}>
          Your collection status couldn’t load, so these buttons may be out of date.
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { overflow: 'hidden', borderWidth: 1, borderRadius: 18 },
  imageFrame: { width: '100%', height: 174, padding: 10, alignItems: 'center', justifyContent: 'center' },
  image: { width: '100%', height: '100%' },
  imageFallback: { fontSize: 11, letterSpacing: 1.4, fontWeight: '700' },
  copy: { paddingHorizontal: 14, paddingVertical: 13, gap: 6 },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  meta: { flex: 1, fontSize: 11, lineHeight: 16 },
  badge: { fontSize: 9, fontWeight: '800', letterSpacing: 1, paddingTop: 2 },
  name: { fontSize: 15, lineHeight: 20, fontWeight: '700' },
  facts: { flexDirection: 'row', gap: 12, paddingTop: 2 },
  fact: { flex: 1, gap: 2 },
  factLabel: { fontSize: 8, letterSpacing: 1.1, fontWeight: '800' },
  factValue: { fontSize: 11, lineHeight: 15 },
  credit: { fontSize: 10, lineHeight: 14 },
  actions: { flexDirection: 'row', gap: 10, paddingHorizontal: 14, paddingVertical: 12, borderTopWidth: 1 },
  actionButton: { flex: 1, minHeight: 42, borderRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 8 },
  actionLabel: { fontSize: 12, fontWeight: '700' },
  errorNote: { fontSize: 12, lineHeight: 17, paddingHorizontal: 14, paddingBottom: 12 },
});
