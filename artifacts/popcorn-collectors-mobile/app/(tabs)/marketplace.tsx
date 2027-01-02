import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useUser } from '@clerk/expo';
import {
  getGetListingsQueryKey,
  getGetMarketplaceOffersQueryKey,
  getGetMyProfileQueryKey,
  useGetListings,
  useGetMarketplaceOffers,
  useGetMyProfile,
} from '@workspace/api-client-react';
import { AppPage } from '@/components/AppPage';
import { BrandHeader } from '@/components/BrandHeader';
import { ListingCard } from '@/components/ListingCard';
import { EmptyState, ErrorState, LoadingState } from '@/components/QueryState';
import { useColors } from '@/hooks/useColors';
import { listingTitle } from '@/lib/marketplace';
import { awaitingMe } from '@/lib/offers';

const TYPE_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'sale', label: 'For sale' },
  { key: 'trade', label: 'Trade' },
] as const;

const CATEGORY_FILTERS = [
  { key: 'all', label: 'All items' },
  { key: 'bucket', label: 'Buckets' },
  { key: 'sipper', label: 'Sippers' },
  { key: 'pin', label: 'Pins' },
  { key: 'loungefly', label: 'Loungefly' },
  { key: 'ears', label: 'Ears' },
  { key: 'medallion', label: 'Medallions' },
  { key: 'ice-cream-bucket', label: 'Ice cream buckets' },
] as const;

type TypeFilter = (typeof TYPE_FILTERS)[number]['key'];
type CategoryFilter = (typeof CATEGORY_FILTERS)[number]['key'];

export default function MarketplaceScreen() {
  const colors = useColors();
  const router = useRouter();
  const { user } = useUser();
  const userId = user?.id;
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');

  const listings = useGetListings({ query: { queryKey: getGetListingsQueryKey(), staleTime: 30_000 } });
  const profile = useGetMyProfile({
    query: {
      queryKey: [...getGetMyProfileQueryKey(), userId ?? 'anonymous'],
      enabled: Boolean(userId),
      retry: false,
      staleTime: 60_000,
    },
  });
  const myId = profile.data?.id;

  const offers = useGetMarketplaceOffers({
    query: { queryKey: getGetMarketplaceOffersQueryKey(), enabled: Boolean(myId), refetchInterval: 10_000 },
  });
  const awaitingCount = awaitingMe(offers.data ?? [], myId).length;

  const filtered = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    return (listings.data ?? []).filter((listing) => {
      if (categoryFilter !== 'all' && listing.productCategory !== categoryFilter) return false;
      if (typeFilter === 'sale' && listing.type === 'trade') return false;
      if (typeFilter === 'trade' && listing.type === 'sale') return false;
      if (!term) return true;
      return [listingTitle(listing), listing.bucketName, listing.memberName, listing.park ?? '', listing.condition]
        .some((value) => value.toLocaleLowerCase().includes(term));
    });
  }, [listings.data, search, typeFilter, categoryFilter]);

  return (
    <AppPage contentStyle={styles.pageContent}>
      <BrandHeader title="Marketplace" subtitle="Buy, sell, and trade with fellow collectors." />
      <View style={styles.quickLinks}>
        <Pressable
          accessibilityRole="button"
          testID="marketplace-my-orders"
          onPress={() => router.push('/orders')}
          style={({ pressed }) => [styles.quickLink, { backgroundColor: colors.secondary, borderColor: colors.border, opacity: pressed ? 0.82 : 1 }]}
        >
          <Ionicons name="receipt-outline" size={16} color={colors.primary} />
          <Text style={[styles.quickLinkText, { color: colors.foreground }]}>My orders</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          testID="marketplace-my-listings"
          onPress={() => router.push('/my-listings')}
          style={({ pressed }) => [styles.quickLink, { backgroundColor: colors.secondary, borderColor: colors.border, opacity: pressed ? 0.82 : 1 }]}
        >
          <Ionicons name="pricetags-outline" size={16} color={colors.primary} />
          <Text style={[styles.quickLinkText, { color: colors.foreground }]}>My listings</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          testID="marketplace-offers"
          onPress={() => router.push('/offers')}
          style={({ pressed }) => [styles.quickLink, { backgroundColor: colors.secondary, borderColor: colors.border, opacity: pressed ? 0.82 : 1 }]}
        >
          <Ionicons name="pricetag-outline" size={16} color={colors.primary} />
          <Text style={[styles.quickLinkText, { color: colors.foreground }]}>Offers</Text>
          {awaitingCount > 0 ? (
            <View style={[styles.countBadge, { backgroundColor: colors.primary }]}>
              <Text style={[styles.countBadgeText, { color: colors.primaryForeground }]}>{awaitingCount}</Text>
            </View>
          ) : null}
        </Pressable>
      </View>
      <View style={[styles.searchWrap, { backgroundColor: colors.input, borderColor: colors.border }]}>
        <Ionicons name="search" size={18} color={colors.mutedForeground} />
        <TextInput
          accessibilityLabel="Search the marketplace"
          testID="marketplace-search"
          value={search}
          onChangeText={setSearch}
          placeholder="Search listings, sellers, parks"
          placeholderTextColor={colors.mutedForeground}
          autoCapitalize="none"
          returnKeyType="search"
          style={[styles.searchInput, { color: colors.foreground }]}
        />
        {search ? <Text onPress={() => setSearch('')} style={[styles.clear, { color: colors.primary }]}>Clear</Text> : null}
      </View>
      <View style={styles.chipRow}>
        {TYPE_FILTERS.map((filter) => (
          <Pressable
            key={filter.key}
            accessibilityRole="button"
            testID={`marketplace-type-${filter.key}`}
            onPress={() => setTypeFilter(filter.key)}
            style={[
              styles.chip,
              {
                backgroundColor: typeFilter === filter.key ? colors.primary : colors.muted,
                borderColor: colors.border,
              },
            ]}
          >
            <Text style={[styles.chipText, { color: typeFilter === filter.key ? colors.primaryForeground : colors.foreground }]}>
              {filter.label}
            </Text>
          </Pressable>
        ))}
      </View>
      <View style={styles.chipRow}>
        {CATEGORY_FILTERS.map((filter) => (
          <Pressable
            key={filter.key}
            accessibilityRole="button"
            testID={`marketplace-category-${filter.key}`}
            onPress={() => setCategoryFilter(filter.key)}
            style={[
              styles.chip,
              {
                backgroundColor: categoryFilter === filter.key ? colors.primary : colors.muted,
                borderColor: colors.border,
              },
            ]}
          >
            <Text style={[styles.chipText, { color: categoryFilter === filter.key ? colors.primaryForeground : colors.foreground }]}>
              {filter.label}
            </Text>
          </Pressable>
        ))}
      </View>
      {listings.isPending ? (
        <LoadingState label="Loading marketplace listings…" />
      ) : listings.isError ? (
        <ErrorState onRetry={() => void listings.refetch()} />
      ) : filtered.length === 0 ? (
        <EmptyState title="No listings match" detail="Try a different search or check back soon — new listings appear often." />
      ) : (
        <View style={styles.list}>
          <Text style={[styles.count, { color: colors.mutedForeground }]}>
            {filtered.length.toLocaleString()} {filtered.length === 1 ? 'listing' : 'listings'}
          </Text>
          {filtered.map((item) => (
            <ListingCard key={item.id} listing={item} isOwn={Boolean(myId) && item.memberId === myId} />
          ))}
        </View>
      )}
    </AppPage>
  );
}

const styles = StyleSheet.create({
  pageContent: { gap: 15 },
  quickLinks: { flexDirection: 'row', gap: 10 },
  quickLink: { flex: 1, minHeight: 44, borderWidth: 1, borderRadius: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
  quickLinkText: { fontSize: 13, fontWeight: '700' },
  countBadge: { minWidth: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 },
  countBadgeText: { fontSize: 11, fontWeight: '800' },
  searchWrap: { height: 48, borderWidth: 1, borderRadius: 15, paddingHorizontal: 13, flexDirection: 'row', alignItems: 'center', gap: 9 },
  searchInput: { flex: 1, height: '100%', fontSize: 13 },
  clear: { fontSize: 12, fontWeight: '700', padding: 5 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  chipText: { fontSize: 12, fontWeight: '700' },
  count: { fontSize: 11, paddingHorizontal: 2, paddingBottom: 1 },
  list: { gap: 12, paddingBottom: 12 },
});
