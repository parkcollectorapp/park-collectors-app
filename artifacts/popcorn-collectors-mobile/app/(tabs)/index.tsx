import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useClerk } from '@clerk/expo';
import { useQueryClient } from '@tanstack/react-query';
import {
  getGetBucketsQueryKey,
  getGetReleasesQueryKey,
  useGetBuckets,
  useGetReleases,
} from '@workspace/api-client-react';
import { AppPage } from '@/components/AppPage';
import { BrandHeader } from '@/components/BrandHeader';
import { ErrorState, LoadingState } from '@/components/QueryState';
import { useColors } from '@/hooks/useColors';

const logo = require('@/assets/images/collectors-logo.png');

function ExploreLink({
  href,
  params,
  icon,
  title,
  detail,
}: {
  href: '/(tabs)/catalog' | '/(tabs)/collection';
  params?: { view: string };
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  detail: string;
}) {
  const colors = useColors();
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="button"
      testID={`home-${title.toLowerCase().replaceAll(' ', '-')}`}
      onPress={() => (params ? router.push({ pathname: href, params }) : router.push(href))}
      style={({ pressed }) => [
        styles.exploreCard,
        {
          backgroundColor: colors.card,
          borderColor: colors.border,
          opacity: pressed ? 0.82 : 1,
          transform: [{ scale: pressed ? 0.985 : 1 }],
        },
      ]}
    >
      <View style={[styles.exploreIcon, { backgroundColor: colors.secondary }]}>
        <Ionicons name={icon} size={22} color={colors.primary} />
      </View>
      <View style={styles.exploreCopy}>
        <Text style={[styles.exploreTitle, { color: colors.foreground }]}>{title}</Text>
        <Text style={[styles.exploreDetail, { color: colors.mutedForeground }]}>{detail}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.primary} />
    </Pressable>
  );
}

export default function HomeScreen() {
  const colors = useColors();
  const router = useRouter();
  const { signOut } = useClerk();
  const queryClient = useQueryClient();
  const buckets = useGetBuckets({ query: { queryKey: getGetBucketsQueryKey(), staleTime: 60_000 } });
  const releases = useGetReleases({ query: { queryKey: getGetReleasesQueryKey(), staleTime: 60_000 } });
  const handleSignOut = async () => {
    await signOut();
    queryClient.clear();
    router.replace('/');
  };

  return (
    <AppPage>
      <BrandHeader title="A little magic, kept close" subtitle="Your park-day keepsakes, together." />
      <View style={[styles.hero, { borderColor: colors.border }]}>
        <Image source={logo} style={styles.heroLogo} resizeMode="contain" accessibilityLabel="The Park Collectors App" />
        <Text style={[styles.heroTitle, { color: colors.foreground }]}>Made for the memories you collect.</Text>
        <Text style={[styles.heroText, { color: colors.mutedForeground }]}>
          Browse park releases, find a favorite design, and keep discovering.
        </Text>
      </View>

      {buckets.isPending ? (
        <LoadingState label="Opening the collector catalog…" />
      ) : buckets.isError ? (
        <ErrorState onRetry={() => void buckets.refetch()} />
      ) : (
        <View style={styles.statsRow}>
          <View style={[styles.stat, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.statValue, { color: colors.primary }]}>{buckets.data.length.toLocaleString()}</Text>
            <Text style={[styles.statLabel, { color: colors.mutedForeground }]}>catalog designs</Text>
          </View>
          <View style={[styles.stat, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.statValue, { color: colors.primary }]}>
              {releases.isSuccess ? releases.data.filter((item) => item.isNew).length.toLocaleString() : '—'}
            </Text>
            <Text style={[styles.statLabel, { color: colors.mutedForeground }]}>new releases</Text>
          </View>
        </View>
      )}

      <View style={styles.sectionHeading}>
        <Text style={[styles.sectionTitle, { color: colors.foreground }]}>Start exploring</Text>
        <Text style={[styles.sectionCaption, { color: colors.mutedForeground }]}>Live from the Park Collectors catalog</Text>
      </View>
      <ExploreLink
        href="/(tabs)/catalog"
        icon="albums-outline"
        title="Browse the catalog"
        detail="Explore popcorn bucket designs by park and year."
      />
      <ExploreLink
        href="/(tabs)/collection"
        icon="library-outline"
        title="My Collection"
        detail="See the buckets you own and the ones on your wishlist."
      />
      <ExploreLink
        href="/(tabs)/catalog"
        params={{ view: 'releases' }}
        icon="sparkles-outline"
        title="New releases"
        detail="See the latest additions to the collector guide."
      />
      <Text style={[styles.footerNote, { color: colors.mutedForeground }]}>
        Keep every keepsake in view — your collection and wishlist stay in sync with the Park Collectors website.
      </Text>
      <Pressable accessibilityRole="button" testID="home-sign-out" onPress={() => void handleSignOut()}>
        <Text style={[styles.signOut, { color: colors.primary }]}>Sign out</Text>
      </Pressable>
    </AppPage>
  );
}

const styles = StyleSheet.create({
  hero: {
    alignItems: 'center',
    padding: 18,
    borderWidth: 1,
    borderRadius: 22,
    backgroundColor: 'rgba(27, 25, 57, 0.88)',
    gap: 9,
  },
  heroLogo: { width: 176, height: 176, borderRadius: 22 },
  heroTitle: { fontFamily: 'Georgia', fontSize: 22, lineHeight: 28, textAlign: 'center' },
  heroText: { maxWidth: 280, fontSize: 13, lineHeight: 20, textAlign: 'center' },
  statsRow: { flexDirection: 'row', gap: 10 },
  stat: { flex: 1, minHeight: 84, padding: 14, borderWidth: 1, borderRadius: 16, justifyContent: 'center', gap: 4 },
  statValue: { fontSize: 23, fontWeight: '800' },
  statLabel: { fontSize: 11 },
  sectionHeading: { gap: 3, paddingTop: 4 },
  sectionTitle: { fontFamily: 'Georgia', fontSize: 21 },
  sectionCaption: { fontSize: 12 },
  exploreCard: { minHeight: 78, borderRadius: 18, borderWidth: 1, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 },
  exploreIcon: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  exploreCopy: { flex: 1, gap: 3 },
  exploreTitle: { fontSize: 14, fontWeight: '700' },
  exploreDetail: { fontSize: 11, lineHeight: 16 },
  footerNote: { textAlign: 'center', fontSize: 11, lineHeight: 17, paddingHorizontal: 12, paddingTop: 4 },
  signOut: { textAlign: 'center', fontSize: 12, fontWeight: '700', paddingVertical: 10 },
});
