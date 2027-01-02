import React, { useEffect, useMemo, useRef } from 'react';
import { Alert, Image, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth, useUser } from '@clerk/expo';
import { useQueryClient } from '@tanstack/react-query';
import {
  getGetListingsQueryKey,
  getGetMyProfileQueryKey,
  useGetListings,
  useGetMyProfile,
  useRecordMarketplaceListingView,
  useSetMarketplaceListingFavorite,
} from '@workspace/api-client-react';
import { MakeOfferButton } from '@/components/MarketplaceOffers';
import { ErrorState, LoadingState } from '@/components/QueryState';
import { useColors } from '@/hooks/useColors';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { errorMessage, formatMoney, listingTitle, useListingImageSource } from '@/lib/marketplace';

function ListingPhoto({ url, width }: { url: string; width: number }) {
  const source = useListingImageSource(url);
  const colors = useColors();
  if (!source) {
    return (
      <View style={[styles.photo, { width }, styles.photoPlaceholder]}>
        <Ionicons name="image-outline" size={34} color={colors.primary} />
      </View>
    );
  }
  return <Image source={source} style={[styles.photo, { width }]} resizeMode="contain" />;
}

export default function ListingDetailScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { isLoaded, isSignedIn } = useAuth();
  const { user } = useUser();
  const userId = user?.id;
  const { id } = useLocalSearchParams<{ id: string }>();
  const { width: windowWidth } = useWindowDimensions();
  const photoWidth = Math.max(260, windowWidth - 42);

  const listings = useGetListings({
    query: { queryKey: getGetListingsQueryKey(), enabled: isLoaded && Boolean(isSignedIn), staleTime: 30_000 },
  });
  const profile = useGetMyProfile({
    query: {
      queryKey: [...getGetMyProfileQueryKey(), userId ?? 'anonymous'],
      enabled: Boolean(userId),
      retry: false,
      staleTime: 60_000,
    },
  });
  const listing = useMemo(
    () => (listings.data ?? []).find((item) => item.id === id),
    [listings.data, id],
  );
  const isOwn = Boolean(listing && profile.data && listing.memberId === profile.data.id);

  const recordView = useRecordMarketplaceListingView();
  const recordedFor = useRef<string | null>(null);
  useEffect(() => {
    if (listing && !isOwn && recordedFor.current !== listing.id) {
      recordedFor.current = listing.id;
      recordView.mutate({ id: listing.id });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listing?.id, isOwn]);

  const favorite = useSetMarketplaceListingFavorite({
    mutation: {
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: getGetListingsQueryKey() });
      },
      onError: (error) => Alert.alert('Could not update favorite', errorMessage(error)),
    },
  });

  if (!isLoaded) return <LoadingState label="Preparing your collector app…" />;
  if (!isSignedIn) return <Redirect href="/sign-in" />;

  const canBuy = Boolean(
    listing && !isOwn && listing.type !== 'trade' && listing.status === 'listed'
    && (listing.quantityAvailable === undefined || listing.quantityAvailable > 0),
  );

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
          testID="listing-detail-back"
          onPress={() => router.back()}
          style={({ pressed }) => [styles.back, { borderColor: colors.border, opacity: pressed ? 0.7 : 1 }]}
        >
          <Ionicons name="arrow-back" size={18} color={colors.primary} />
          <Text style={{ color: colors.foreground, fontWeight: '700' }}>Back to marketplace</Text>
        </Pressable>
        {listings.isPending ? (
          <LoadingState label="Opening this listing…" />
        ) : listings.isError ? (
          <ErrorState onRetry={() => void listings.refetch()} />
        ) : !listing ? (
          <View style={[styles.info, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.body, { color: colors.foreground }]}>
              This listing is no longer available. It may have sold or been removed by the seller.
            </Text>
          </View>
        ) : (
          <>
            {listing.photoUrls && listing.photoUrls.length > 0 ? (
              <ScrollView
                horizontal
                pagingEnabled
                showsHorizontalScrollIndicator={false}
                style={[styles.photoPager, { borderColor: colors.border }]}
              >
                {listing.photoUrls.map((url) => (
                  <ListingPhoto key={url} url={url} width={photoWidth} />
                ))}
              </ScrollView>
            ) : (
              <View style={[styles.photoPager, styles.photoPlaceholder, { borderColor: colors.border }]}>
                <Ionicons name="sparkles" size={42} color={colors.primary} />
              </View>
            )}
            <View style={styles.titleRow}>
              <Text style={[styles.title, { color: colors.foreground }]}>{listingTitle(listing)}</Text>
              {!isOwn ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={listing.isFavorited ? 'Remove from favorites' : 'Save to favorites'}
                  testID="listing-favorite"
                  disabled={favorite.isPending}
                  onPress={() => favorite.mutate({ id: listing.id, data: { favorited: !listing.isFavorited } })}
                  style={({ pressed }) => [styles.favoriteButton, { borderColor: colors.border, opacity: pressed ? 0.7 : 1 }]}
                >
                  <Ionicons
                    name={listing.isFavorited ? 'heart' : 'heart-outline'}
                    size={20}
                    color={colors.primary}
                  />
                </Pressable>
              ) : null}
            </View>
            <Text style={[styles.price, { color: colors.primary }]}>{formatMoney(listing.price)}</Text>
            <Text style={[styles.location, { color: colors.mutedForeground }]}>
              {listing.condition} · Sold by {listing.memberName}
              {listing.park ? ` · ${listing.park}` : ''}
              {listing.sellerZip ? ` · Ships from ${listing.sellerZip}` : ''}
            </Text>
            {listing.bucketName && listing.bucketName !== listingTitle(listing) ? (
              <View style={[styles.info, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Text style={[styles.label, { color: colors.primary }]}>CATALOG ITEM</Text>
                <Text style={[styles.body, { color: colors.foreground }]}>{listing.bucketName}</Text>
              </View>
            ) : null}
            {listing.notes ? (
              <View style={[styles.info, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Text style={[styles.label, { color: colors.primary }]}>SELLER NOTES</Text>
                <Text style={[styles.body, { color: colors.foreground }]}>{listing.notes}</Text>
              </View>
            ) : null}
            <View style={[styles.info, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Text style={[styles.label, { color: colors.primary }]}>DETAILS</Text>
              <Text style={[styles.body, { color: colors.foreground }]}>
                {listing.type === 'trade' ? 'Trade only' : listing.type === 'both' ? 'For sale or trade' : 'For sale'}
                {listing.quantityAvailable !== undefined ? ` · ${listing.quantityAvailable} available` : ''}
                {'\n'}Shipping is calculated at checkout from the seller’s ZIP
                {listing.sellerZip ? ` (${listing.sellerZip})` : ''}. Payment is held securely and
                released to the seller after delivery is confirmed.
              </Text>
            </View>
            {isOwn ? (
              <View style={[styles.info, { backgroundColor: colors.secondary, borderColor: colors.border }]}>
                <Text style={[styles.body, { color: colors.foreground }]}>
                  This is your listing — status “{listing.status}”
                  {listing.reviewStatus ? `, review ${listing.reviewStatus}` : ''}. Manage it from My listings.
                </Text>
              </View>
            ) : listing.type === 'trade' ? (
              <View style={[styles.info, { backgroundColor: colors.secondary, borderColor: colors.border }]}>
                <Text style={[styles.body, { color: colors.foreground }]}>
                  This is a trade-only listing. Trade offers are arranged on the website for now.
                </Text>
              </View>
            ) : canBuy ? (
              <Pressable
                accessibilityRole="button"
                testID="listing-buy"
                onPress={() => router.push({ pathname: '/listing/checkout/[id]', params: { id: listing.id } })}
                style={({ pressed }) => [styles.buyButton, { backgroundColor: colors.primary, opacity: pressed ? 0.82 : 1 }]}
              >
                <Text style={[styles.buyText, { color: colors.primaryForeground }]}>Buy now</Text>
              </Pressable>
            ) : (
              <View style={[styles.info, { backgroundColor: colors.secondary, borderColor: colors.border }]}>
                <Text style={[styles.body, { color: colors.foreground }]}>This listing is not available for purchase right now.</Text>
              </View>
            )}
            <MakeOfferButton item={listing} isOwn={isOwn} />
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
  photoPager: { width: '100%', height: 300, borderWidth: 1, borderRadius: 22, backgroundColor: '#111229' },
  photo: { height: 298 },
  photoPlaceholder: { alignItems: 'center', justifyContent: 'center' },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  title: { flex: 1, fontFamily: 'Georgia', fontSize: 24, lineHeight: 31 },
  favoriteButton: { width: 42, height: 42, borderWidth: 1, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  price: { fontSize: 22, lineHeight: 28, fontWeight: '800' },
  location: { fontSize: 13, lineHeight: 19 },
  info: { padding: 15, gap: 6, borderWidth: 1, borderRadius: 16 },
  label: { fontSize: 9, letterSpacing: 1.25, fontWeight: '800' },
  body: { fontSize: 13, lineHeight: 20 },
  buyButton: { minHeight: 52, borderRadius: 15, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  buyText: { fontSize: 15, fontWeight: '800' },
});
