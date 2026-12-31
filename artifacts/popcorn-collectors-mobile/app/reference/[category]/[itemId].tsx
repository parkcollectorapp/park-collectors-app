import React, { useEffect, useState } from 'react';
import { Image, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@clerk/expo';
import { getGetReferenceCatalogAdditionsQueryKey, useGetReferenceCatalogAdditions } from '@workspace/api-client-react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { EmptyState, LoadingState } from '@/components/QueryState';
import { useBucketImageSource } from '@/hooks/useBucketImage';
import { useColors } from '@/hooks/useColors';
import { useReferenceCollection, useReferenceToggles, useReferenceWishlist } from '@/hooks/useReferenceState';
import {
  collectorCategories,
  collectorCategoryLabel,
  findReferenceCatalogItem,
  formatCatalogDate,
  referenceDetailAvailability,
  referenceSectionFor,
} from '@/lib/referenceCatalog';

function ReferencePhoto({ url, height }: { url: string; height: number }) {
  const colors = useColors();
  const imageSource = useBucketImageSource(url);
  const [imageFailed, setImageFailed] = useState(false);
  useEffect(() => {
    setImageFailed(false);
  }, [url]);
  return (
    <View style={[styles.imageFrame, { borderColor: colors.border, height }]}>
      {imageSource && !imageFailed ? (
        <Image source={imageSource} style={styles.image} resizeMode="contain" onError={() => setImageFailed(true)} />
      ) : (
        <Ionicons name="sparkles" size={42} color={colors.primary} />
      )}
    </View>
  );
}

export default function ReferenceItemDetailScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { isLoaded, isSignedIn } = useAuth();
  const { category, itemId } = useLocalSearchParams<{ category: string; itemId: string }>();
  const additions = useGetReferenceCatalogAdditions({
    query: { queryKey: getGetReferenceCatalogAdditionsQueryKey(), staleTime: 60_000 },
  });
  const collection = useReferenceCollection();
  const wishlist = useReferenceWishlist();
  const toggles = useReferenceToggles();

  const item = itemId ? findReferenceCatalogItem(itemId, additions.data) : undefined;
  const valid = Boolean(item && category && item.category === category);
  const section = category ? referenceSectionFor(category) : undefined;
  const owned = Boolean(item && collection.data?.some((entry) => entry.itemId === item.id && entry.owned));
  const wished = Boolean(item && wishlist.data?.some((entry) => entry.itemId === item.id && entry.wishlisted));
  const saving = item ? toggles.pendingId === item.id : false;
  const toggleDisabled = saving || collection.isPending || wishlist.isPending;

  if (!isLoaded) return <LoadingState label="Preparing your collector app…" />;
  if (!isSignedIn) return <Redirect href="/sign-in" />;

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: Platform.OS === 'web' ? 67 : insets.top + 8, paddingBottom: Platform.OS === 'web' ? 34 : insets.bottom + 24 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          testID="reference-detail-back"
          onPress={() => router.back()}
          style={({ pressed }) => [styles.back, { borderColor: colors.border, opacity: pressed ? 0.7 : 1 }]}
        >
          <Ionicons name="arrow-back" size={18} color={colors.primary} />
          <Text style={{ color: colors.foreground, fontWeight: '700' }}>
            Back to {collectorCategories.find((entry) => entry.key === category)?.label.toLowerCase() ?? 'catalog'}
          </Text>
        </Pressable>
        {!item && additions.isPending ? (
          <LoadingState label="Opening this catalog item…" />
        ) : !valid || !item ? (
          <EmptyState title="Item not found" detail="This catalog entry does not exist in that catalog." />
        ) : (
          <>
            {item.setImage ? (
              <Text style={[styles.photoHeading, { color: colors.foreground }]}>Individual pin</Text>
            ) : null}
            <ReferencePhoto url={item.imageUrl} height={300} />
            {item.imageCredit ? (
              <Text style={[styles.credit, { color: colors.mutedForeground }]}>Photo: {item.imageCredit}</Text>
            ) : null}
            {item.setImage ? (
              <>
                <Text style={[styles.photoHeading, { color: colors.foreground }]}>Complete set / assortment</Text>
                <ReferencePhoto url={item.setImage.url} height={240} />
                <Text style={[styles.credit, { color: colors.mutedForeground }]}>
                  {item.setImage.caption} · Photo: {item.setImage.credit}
                </Text>
              </>
            ) : null}
            {item.additionalImages?.map((image) => (
              <View key={`${image.url}-${image.caption}`} style={styles.extraPhoto}>
                <Text style={[styles.photoHeading, { color: colors.foreground }]}>{image.caption}</Text>
                <ReferencePhoto url={image.url} height={240} />
                <Text style={[styles.credit, { color: colors.mutedForeground }]}>Photo: {image.credit}</Text>
              </View>
            ))}
            <Text style={[styles.eyebrow, { color: colors.primary }]}>
              {collectorCategoryLabel(item.category).toUpperCase()}
              {item.year ? ` · ${item.year}` : ''}
            </Text>
            <Text style={[styles.title, { color: colors.foreground }]}>{item.name}</Text>
            {item.resorts.length > 0 ? (
              <Text style={[styles.location, { color: colors.mutedForeground }]}>{item.resorts.join(', ')}</Text>
            ) : null}
            {item.location ? (
              <Text style={[styles.location, { color: colors.mutedForeground }]}>{item.location}</Text>
            ) : null}
            <View style={[styles.info, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Text style={[styles.label, { color: colors.primary }]}>AVAILABILITY</Text>
              <Text style={[styles.body, { color: colors.foreground }]}>{referenceDetailAvailability(item)}</Text>
              {item.availability ? (
                <>
                  <Text style={[styles.label, styles.labelSpaced, { color: colors.primary }]}>SOURCE STATUS</Text>
                  <Text style={[styles.body, { color: colors.foreground }]}>{item.availability}</Text>
                </>
              ) : null}
              <Text style={[styles.label, styles.labelSpaced, { color: colors.primary }]}>REPORTED PRICE</Text>
              <Text style={[styles.body, { color: colors.foreground }]}>{item.price ?? 'Not supplied by source'}</Text>
            </View>
            {item.notes ? (
              <View style={[styles.info, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Text style={[styles.label, { color: colors.primary }]}>NOTES</Text>
                <Text style={[styles.body, { color: colors.foreground }]}>{item.notes}</Text>
              </View>
            ) : null}
            <View style={styles.actions}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={owned ? 'Remove from collection' : 'Add to collection'}
                testID="reference-add-collection"
                disabled={toggleDisabled}
                onPress={() => toggles.setOwned(item.id, !owned)}
                style={({ pressed }) => [
                  styles.actionButton,
                  { backgroundColor: colors.primary, opacity: pressed || saving ? 0.78 : 1 },
                ]}
              >
                <Ionicons name={owned ? 'checkmark-circle' : 'add-circle-outline'} size={18} color={colors.primaryForeground} />
                <Text style={[styles.actionLabel, { color: colors.primaryForeground }]}>
                  {owned ? `In my ${section?.label ?? 'collection'}` : `Add to my ${section?.label ?? 'collection'}`}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={wished ? 'Remove from wish list' : 'Add to wish list'}
                testID="reference-add-wishlist"
                disabled={toggleDisabled}
                onPress={() => toggles.setWishlisted(item.id, !wished)}
                style={({ pressed }) => [
                  styles.actionButton,
                  {
                    backgroundColor: colors.card,
                    borderColor: colors.border,
                    borderWidth: 1,
                    opacity: pressed || saving ? 0.78 : 1,
                  },
                ]}
              >
                <Ionicons name={wished ? 'heart' : 'heart-outline'} size={18} color={colors.primary} />
                <Text style={[styles.actionLabel, { color: colors.foreground }]}>
                  {wished ? 'On my wish list' : 'Add to my wish list'}
                </Text>
              </Pressable>
            </View>
            {collection.isError || wishlist.isError ? (
              <Text style={[styles.actionNote, { color: colors.mutedForeground }]}>
                We couldn’t load your collection status, so these buttons may be out of date.
              </Text>
            ) : null}
            {toggles.errors[item.id] ? (
              <Text style={[styles.actionNote, { color: colors.destructive }]}>{toggles.errors[item.id]}</Text>
            ) : null}
            <View style={[styles.info, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Text style={[styles.label, { color: colors.primary }]}>SOURCES</Text>
              {item.sourceUrl ? (
                <Pressable
                  accessibilityRole="link"
                  testID="reference-source-link"
                  onPress={() => void Linking.openURL(item.sourceUrl)}
                >
                  <Text style={[styles.body, styles.sourceLink, { color: colors.primary }]}>
                    {item.sourceTitle || 'View source'}
                  </Text>
                </Pressable>
              ) : (
                <Text style={[styles.body, { color: colors.foreground }]}>{item.sourceTitle || 'Source link not supplied'}</Text>
              )}
              {item.additionalSources?.map((source) => (
                <Pressable
                  key={source.url}
                  accessibilityRole="link"
                  onPress={() => void Linking.openURL(source.url)}
                >
                  <Text style={[styles.body, styles.sourceLink, { color: colors.primary }]}>
                    {source.title} · {formatCatalogDate(source.reportedOn)}
                  </Text>
                </Pressable>
              ))}
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { flexGrow: 1, paddingHorizontal: 20, gap: 14 },
  back: { minHeight: 42, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, borderWidth: 1, borderRadius: 13 },
  imageFrame: { width: '100%', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: 22, backgroundColor: '#111229', padding: 18 },
  image: { width: '100%', height: '100%' },
  photoHeading: { fontFamily: 'Georgia', fontSize: 17, lineHeight: 23, marginTop: 4 },
  extraPhoto: { gap: 14 },
  credit: { fontSize: 11, lineHeight: 16 },
  eyebrow: { fontSize: 9, letterSpacing: 1.25, fontWeight: '800', marginTop: 2 },
  title: { fontFamily: 'Georgia', fontSize: 26, lineHeight: 33 },
  location: { fontSize: 13, lineHeight: 19 },
  info: { padding: 15, gap: 6, borderWidth: 1, borderRadius: 16 },
  label: { fontSize: 9, letterSpacing: 1.25, fontWeight: '800' },
  labelSpaced: { marginTop: 8 },
  body: { fontSize: 13, lineHeight: 20 },
  sourceLink: { fontWeight: '700', paddingVertical: 2 },
  actions: { flexDirection: 'row', gap: 10 },
  actionButton: { flex: 1, minHeight: 48, borderRadius: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingHorizontal: 10 },
  actionLabel: { fontSize: 13, fontWeight: '700' },
  actionNote: { fontSize: 12, lineHeight: 17 },
});
