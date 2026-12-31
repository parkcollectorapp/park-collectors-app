import React, { useEffect, useState } from 'react';
import { Image, Platform, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import {
  getGetBucketQueryKey,
  getGetBucketsQueryKey,
  getGetCollectorSummaryQueryKey,
  getGetMyShelfQueryKey,
  getGetReleasesQueryKey,
  useGetBucket,
  useGetMyShelf,
  useUpdateBucketState,
  type Bucket,
} from '@workspace/api-client-react';
import { useAuth } from '@clerk/expo';
import { Redirect } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { LoadingState, ErrorState } from '@/components/QueryState';
import { BehindBucket, BucketAwardRibbon } from '@/components/BehindBucket';
import { BehindBucketChecklist } from '@/components/BuyingChecklist';
import { BucketRatings } from '@/components/BucketRatings';
import { MarketValuePanel } from '@/components/MarketValuePanel';
import { ReleaseHistory } from '@/components/ReleaseHistory';
import { PurchaseDetailsForm } from '@/components/PurchaseDetailsForm';
import { BucketContributions } from '@/components/BucketContributions';
import { useBucketImageSource } from '@/hooks/useBucketImage';
import { useColors } from '@/hooks/useColors';
import { catalogDisplayCharacterTags, guideLayoutForBucket } from '@/lib/behindBucket';
import { catalogPhotoCredit } from '@/lib/ownerGuide';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type Colors = ReturnType<typeof useColors>;

function TagGroup({ label, values, colors }: { label: string; values: string[]; colors: Colors }) {
  if (!values.length) return null;
  return (
    <View style={styles.tagGroup}>
      <Text style={[styles.tagLabel, { color: colors.mutedForeground }]}>{label}</Text>
      <View style={styles.tagRow}>
        {values.map((value) => (
          <View key={value} style={[styles.tag, { borderColor: colors.border, backgroundColor: colors.card }]}>
            <Text style={[styles.tagText, { color: colors.foreground }]}>{value}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

export default function BucketDetailScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { isLoaded, isSignedIn } = useAuth();
  const { id } = useLocalSearchParams<{ id: string }>();
  const bucket = useGetBucket(id ?? '', {
    query: {
      queryKey: getGetBucketQueryKey(id ?? ''),
      enabled: Boolean(id) && isLoaded && Boolean(isSignedIn),
    },
  });
  const queryClient = useQueryClient();
  const shelf = useGetMyShelf({
    query: {
      queryKey: getGetMyShelfQueryKey(),
      enabled: isLoaded && Boolean(isSignedIn),
      staleTime: 60_000,
    },
  });
  const updateState = useUpdateBucketState();
  const imageSource = useBucketImageSource(bucket.data?.imageUrl);
  const [imageFailed, setImageFailed] = useState(false);
  const [shareNotice, setShareNotice] = useState('');
  const [shareManual, setShareManual] = useState(false);
  useEffect(() => {
    setImageFailed(false);
  }, [id]);

  const data: Bucket | undefined = bucket.data;
  const ownedBucket = data ? shelf.data?.owned.find((item) => item.id === data.id) : undefined;
  const owned = Boolean(ownedBucket);
  const wished = Boolean(data && shelf.data?.wishlist.some((item) => item.id === data.id));
  const toggleState = (field: 'owned' | 'wishlisted', current: boolean) => {
    if (!data) return;
    updateState.mutate(
      { id: data.id, data: { [field]: !current } },
      {
        onSuccess: () => {
          void queryClient.invalidateQueries({ queryKey: getGetMyShelfQueryKey() });
          void queryClient.invalidateQueries({ queryKey: getGetBucketsQueryKey() });
          void queryClient.invalidateQueries({ queryKey: getGetReleasesQueryKey() });
          void queryClient.invalidateQueries({ queryKey: getGetCollectorSummaryQueryKey() });
          void queryClient.invalidateQueries({ queryKey: getGetBucketQueryKey(data.id) });
        },
      },
    );
  };

  const share = async () => {
    if (!data) return;
    setShareNotice('');
    setShareManual(false);
    const url = `https://buckets.herewegovacations.com/bucket/${encodeURIComponent(data.id)}`;
    try {
      await Share.share({
        title: data.name,
        message: `${data.name} — The Park Collectors App\n${url}`,
        url,
      });
    } catch {
      setShareManual(true);
      setShareNotice('Copy this bucket link to share it.');
    }
  };

  if (!isLoaded) return <LoadingState label="Preparing your collector app…" />;
  if (!isSignedIn) return <Redirect href="/sign-in" />;

  const shareUrl = data ? `https://buckets.herewegovacations.com/bucket/${encodeURIComponent(data.id)}` : '';
  const photoCredit = data ? catalogPhotoCredit(data) : null;
  const layout = data ? guideLayoutForBucket(data) : { toyStoryLayout: false, hiddenSectionHeadings: [] as string[] };
  const fallbackHighlights = data
    ? [
        data.notes.trim() ? `Catalog note: ${data.notes.trim()}` : '',
        data.characters.length
          ? `Characters: ${catalogDisplayCharacterTags(data.characters).join(', ')}`
          : '',
        data.seasons.length ? `Season: ${data.seasons.join(', ')}` : '',
        data.festivals.length ? `Festival: ${data.festivals.join(', ')}` : '',
      ].filter(Boolean)
    : [];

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
          testID="bucket-detail-back"
          onPress={() => router.back()}
          style={({ pressed }) => [styles.back, { borderColor: colors.border, opacity: pressed ? 0.7 : 1 }]}
        >
          <Ionicons name="arrow-back" size={18} color={colors.primary} />
          <Text style={{ color: colors.foreground, fontWeight: '700' }}>Back to catalog</Text>
        </Pressable>
        {bucket.isPending ? (
          <LoadingState label="Opening this design…" />
        ) : bucket.isError || !data ? (
          <ErrorState onRetry={() => void bucket.refetch()} />
        ) : (
          <>
            <BucketAwardRibbon story={data.behindBucketStory} />
            <View style={[styles.imageFrame, { borderColor: colors.border }]}>
              {imageSource && !imageFailed ? (
                <Image source={imageSource} style={styles.image} resizeMode="contain" onError={() => setImageFailed(true)} />
              ) : (
                <Ionicons name="sparkles" size={42} color={colors.primary} />
              )}
            </View>
            {photoCredit ? (
              <Text style={[styles.photoCredit, { color: colors.mutedForeground }]}>{photoCredit}</Text>
            ) : null}

            <Text style={[styles.eyebrow, { color: colors.primary }]}>
              {data.releases.length > 1
                ? `${data.releases.length} recorded park releases`
                : `${data.destination} · ${data.park}`}
            </Text>
            <Text style={[styles.title, { color: colors.foreground }]}>{data.name}</Text>
            <Text style={[styles.yearLine, { color: colors.mutedForeground }]}>
              {data.releases.length > 1 ? 'One design · one collection checkbox' : data.year}
            </Text>
            {data.originalPrice ? (
              <Text style={[styles.yearLine, { color: colors.foreground }]}>
                <Text style={styles.bold}>Original price</Text>: {data.originalPrice}
              </Text>
            ) : null}

            <View style={[styles.panel, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Text style={[styles.label, { color: colors.primary }]}>BUCKET ACTIONS</Text>
              <Pressable
                accessibilityRole="button"
                testID={`button-share-bucket-${data.id}`}
                onPress={() => void share()}
                style={({ pressed }) => [
                  styles.shareButton,
                  { borderColor: colors.border, opacity: pressed ? 0.7 : 1 },
                ]}
              >
                <Ionicons name="share-outline" size={15} color={colors.foreground} />
                <Text style={[styles.shareLabel, { color: colors.foreground }]}>Share bucket</Text>
              </Pressable>
              {shareNotice ? (
                <Text style={[styles.actionNote, { color: colors.mutedForeground }]}>{shareNotice}</Text>
              ) : null}
              {shareManual ? (
                <Text selectable style={[styles.actionNote, { color: colors.foreground }]}>
                  {shareUrl}
                </Text>
              ) : null}
              <View style={styles.actions}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={owned ? 'Remove from collection' : 'Add to collection'}
                  testID="bucket-add-collection"
                  disabled={updateState.isPending || shelf.isPending}
                  onPress={() => toggleState('owned', owned)}
                  style={({ pressed }) => [
                    styles.actionButton,
                    {
                      backgroundColor: colors.primary,
                      opacity: pressed || updateState.isPending ? 0.78 : 1,
                    },
                  ]}
                >
                  <Ionicons name={owned ? 'checkmark-circle' : 'add-circle-outline'} size={18} color={colors.primaryForeground} />
                  <Text style={[styles.actionLabel, { color: colors.primaryForeground }]}>
                    {owned ? 'In your collection' : 'Add to my collection'}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={wished ? 'Remove from wishlist' : 'Add to wishlist'}
                  testID="bucket-add-wishlist"
                  disabled={updateState.isPending || shelf.isPending}
                  onPress={() => toggleState('wishlisted', wished)}
                  style={({ pressed }) => [
                    styles.actionButton,
                    {
                      backgroundColor: colors.card,
                      borderColor: colors.border,
                      borderWidth: 1,
                      opacity: pressed || updateState.isPending ? 0.78 : 1,
                    },
                  ]}
                >
                  <Ionicons name={wished ? 'heart' : 'heart-outline'} size={18} color={colors.primary} />
                  <Text style={[styles.actionLabel, { color: colors.foreground }]}>
                    {wished ? 'On my wishlist' : 'Add to wishlist'}
                  </Text>
                </Pressable>
              </View>
              {updateState.isError ? (
                <Text style={[styles.actionNote, { color: colors.destructive }]}>
                  That change didn’t save. Please try again.
                </Text>
              ) : null}
              {shelf.isError ? (
                <View style={styles.purchaseArea}>
                  <Text style={[styles.body, { color: colors.foreground }]}>
                    Your private collection details could not be loaded.
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => void shelf.refetch()}
                    style={[styles.retryButton, { borderColor: colors.border }]}
                  >
                    <Text style={[styles.shareLabel, { color: colors.foreground }]}>Try again</Text>
                  </Pressable>
                </View>
              ) : shelf.isPending ? (
                <Text style={[styles.actionNote, { color: colors.mutedForeground }]}>
                  Loading your private collection details…
                </Text>
              ) : ownedBucket ? (
                <PurchaseDetailsForm key={ownedBucket.id} bucket={ownedBucket} />
              ) : (
                <Text style={[styles.actionNote, { color: colors.mutedForeground }]}>
                  Add this bucket to My Collection to record what you paid, where you acquired it, and a
                  memory.
                </Text>
              )}
            </View>

            <BehindBucket
              story={data.behindBucketStory}
              placement="highlights"
              fallbackHighlights={fallbackHighlights}
            />
            <BehindBucketChecklist story={data.behindBucketStory} bucketId={data.id} />
            <BehindBucket
              story={data.behindBucketStory}
              placement="story"
              toyStoryLayout={layout.toyStoryLayout}
              hiddenSectionHeadings={layout.hiddenSectionHeadings}
            />

            <View style={[styles.goldLine, { backgroundColor: colors.primary }]} />
            <Text style={[styles.body, styles.notes, { color: colors.foreground }]}>
              {data.notes || 'A treasured piece of park-day history, ready to find its place in a collector’s cabinet.'}
            </Text>
            <TagGroup label="Characters" values={catalogDisplayCharacterTags(data.characters)} colors={colors} />
            <TagGroup label="Season" values={data.seasons} colors={colors} />
            <TagGroup label="Festival" values={data.festivals} colors={colors} />

            <ReleaseHistory bucket={data} />
            <BucketRatings bucket={data} />

            {data.rareFact ? (
              <View style={[styles.panel, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <View style={styles.rareFactHeading}>
                  <Ionicons name="sparkles" size={21} color={colors.primary} />
                  <Text style={[styles.panelTitle, { color: colors.foreground }]}>Rare fact</Text>
                </View>
                <Text style={[styles.body, { color: colors.foreground }]}>{data.rareFact}</Text>
              </View>
            ) : null}

            <BehindBucket
              story={data.behindBucketStory}
              placement="sidebar"
              toyStoryLayout={layout.toyStoryLayout}
              hiddenSectionHeadings={layout.hiddenSectionHeadings}
            />
            <MarketValuePanel bucket={data} />
            <BucketContributions bucket={data} />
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
  imageFrame: { width: '100%', height: 300, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: 22, backgroundColor: '#111229', padding: 18 },
  image: { width: '100%', height: '100%' },
  photoCredit: { fontSize: 11, lineHeight: 16, textAlign: 'center', marginTop: -6 },
  eyebrow: { fontSize: 10, letterSpacing: 1.25, fontWeight: '800', textTransform: 'uppercase' },
  title: { fontFamily: 'Georgia', fontSize: 26, lineHeight: 33, marginTop: -6 },
  yearLine: { fontSize: 14, lineHeight: 20, marginTop: -8 },
  bold: { fontWeight: '800' },
  panel: { padding: 15, gap: 10, borderWidth: 1, borderRadius: 16 },
  panelTitle: { fontFamily: 'Georgia', fontSize: 19, lineHeight: 25 },
  label: { fontSize: 9, letterSpacing: 1.25, fontWeight: '800' },
  shareButton: {
    minHeight: 38,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderRadius: 11,
  },
  shareLabel: { fontSize: 13, fontWeight: '700' },
  actions: { flexDirection: 'row', gap: 10 },
  actionButton: { flex: 1, minHeight: 48, borderRadius: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingHorizontal: 10 },
  actionLabel: { fontSize: 13, fontWeight: '700' },
  actionNote: { fontSize: 12, lineHeight: 17 },
  purchaseArea: { gap: 8, alignItems: 'flex-start' },
  retryButton: { borderWidth: 1, borderRadius: 11, paddingHorizontal: 12, paddingVertical: 7 },
  goldLine: { height: 2, borderRadius: 1, opacity: 0.7 },
  body: { fontSize: 13, lineHeight: 20 },
  notes: { fontSize: 14, lineHeight: 22 },
  tagGroup: { gap: 7 },
  tagLabel: { fontSize: 12, fontWeight: '700' },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  tag: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  tagText: { fontSize: 12 },
  rareFactHeading: { flexDirection: 'row', alignItems: 'center', gap: 9 },
});
