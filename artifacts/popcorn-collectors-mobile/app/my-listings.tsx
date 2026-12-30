import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Redirect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth, useUser } from '@clerk/expo';
import {
  getGetListingsQueryKey,
  getGetMyProfileQueryKey,
  getGetSellerPayoutsQueryKey,
  useGetListings,
  useGetMyProfile,
  useGetSellerPayouts,
} from '@workspace/api-client-react';
import { AppPage } from '@/components/AppPage';
import { BrandHeader } from '@/components/BrandHeader';
import { ListingCard } from '@/components/ListingCard';
import { EmptyState, ErrorState, LoadingState } from '@/components/QueryState';
import { useColors } from '@/hooks/useColors';
import { openWebsite } from '@/lib/website';

export default function MyListingsScreen() {
  const colors = useColors();
  const router = useRouter();
  const { isLoaded, isSignedIn } = useAuth();
  const { user } = useUser();
  const userId = user?.id;

  const profile = useGetMyProfile({
    query: {
      queryKey: [...getGetMyProfileQueryKey(), userId ?? 'anonymous'],
      enabled: Boolean(userId),
      retry: false,
      staleTime: 60_000,
    },
  });
  const listings = useGetListings({
    query: { queryKey: getGetListingsQueryKey(), enabled: isLoaded && Boolean(isSignedIn), staleTime: 30_000 },
  });
  const payouts = useGetSellerPayouts({
    query: { queryKey: getGetSellerPayoutsQueryKey(), enabled: isLoaded && Boolean(isSignedIn), retry: false, staleTime: 60_000 },
  });

  const myListings = useMemo(
    () => (listings.data ?? []).filter((listing) => listing.memberId === profile.data?.id),
    [listings.data, profile.data?.id],
  );

  if (!isLoaded) return <LoadingState label="Preparing your collector app…" />;
  if (!isSignedIn) return <Redirect href="/sign-in" />;

  return (
    <AppPage contentStyle={styles.pageContent}>
      <BrandHeader title="My listings" subtitle="Everything you currently have in the marketplace." />
      <Pressable
        accessibilityRole="button"
        testID="my-listings-back"
        onPress={() => router.back()}
        style={({ pressed }) => [styles.back, { borderColor: colors.border, opacity: pressed ? 0.7 : 1 }]}
      >
        <Ionicons name="arrow-back" size={18} color={colors.primary} />
        <Text style={{ color: colors.foreground, fontWeight: '700' }}>Back</Text>
      </Pressable>

      {payouts.data ? (
        <View style={[styles.statusCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.label, { color: colors.primary }]}>SELLER STATUS</Text>
          <Text style={[styles.body, { color: colors.foreground }]}>{payouts.data.message}</Text>
          {!payouts.data.shippingProfileReady ? (
            <Text style={[styles.body, { color: colors.mutedForeground }]}>
              Buyers cannot check out until your return address and package details are saved.
            </Text>
          ) : null}
        </View>
      ) : null}

      <Pressable
        accessibilityRole="button"
        testID="my-listings-create-on-website"
        onPress={() => void openWebsite('/listings')}
        style={({ pressed }) => [styles.action, { backgroundColor: colors.secondary, borderColor: colors.border, opacity: pressed ? 0.82 : 1 }]}
      >
        <Text style={[styles.actionTitle, { color: colors.foreground }]}>Create or edit listings on the website</Text>
        <Text style={[styles.body, { color: colors.mutedForeground }]}>
          Listing creation (with photo upload) and seller setup — Stripe payouts and shipping
          profile — are handled on the website for now.
        </Text>
      </Pressable>

      {listings.isPending || profile.isPending ? (
        <LoadingState label="Loading your listings…" />
      ) : listings.isError ? (
        <ErrorState onRetry={() => void listings.refetch()} />
      ) : myListings.length === 0 ? (
        <EmptyState title="No listings yet" detail="Listings you create will appear here with their review and sale status." />
      ) : (
        <View style={styles.list}>
          {myListings.map((listing) => (
            <View key={listing.id} style={styles.listingBlock}>
              <ListingCard listing={listing} isOwn />
              <Text style={[styles.statusLine, { color: colors.mutedForeground }]}>
                Status “{listing.status}”
                {listing.reviewStatus ? ` · Review ${listing.reviewStatus}` : ''}
                {listing.reviewNote ? ` · ${listing.reviewNote}` : ''}
              </Text>
            </View>
          ))}
        </View>
      )}
    </AppPage>
  );
}

const styles = StyleSheet.create({
  pageContent: { gap: 15 },
  back: { minHeight: 42, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, borderWidth: 1, borderRadius: 13 },
  statusCard: { padding: 15, gap: 6, borderWidth: 1, borderRadius: 16 },
  label: { fontSize: 9, letterSpacing: 1.25, fontWeight: '800' },
  body: { fontSize: 13, lineHeight: 20 },
  action: { borderWidth: 1, borderRadius: 16, padding: 15, gap: 5 },
  actionTitle: { fontSize: 14, fontWeight: '700' },
  list: { gap: 12, paddingBottom: 12 },
  listingBlock: { gap: 6 },
  statusLine: { fontSize: 11, lineHeight: 16, paddingHorizontal: 4 },
});
