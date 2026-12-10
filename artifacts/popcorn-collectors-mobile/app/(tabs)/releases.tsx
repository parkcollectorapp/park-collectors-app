import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { getGetReleasesQueryKey, useGetReleases } from '@workspace/api-client-react';
import { AppPage } from '@/components/AppPage';
import { BrandHeader } from '@/components/BrandHeader';
import { BucketCard } from '@/components/BucketCard';
import { EmptyState, ErrorState, LoadingState } from '@/components/QueryState';
import { useColors } from '@/hooks/useColors';

export default function ReleasesScreen() {
  const colors = useColors();
  const releases = useGetReleases({ query: { queryKey: getGetReleasesQueryKey(), staleTime: 60_000 } });

  return (
    <AppPage>
      <BrandHeader title="New releases" subtitle="Fresh finds for your collector guide." />
      <View style={[styles.banner, { borderColor: colors.border, backgroundColor: colors.card }]}>
        <Text style={[styles.bannerEyebrow, { color: colors.primary }]}>THE LATEST FROM THE PARKS</Text>
        <Text style={[styles.bannerTitle, { color: colors.foreground }]}>New designs, worth remembering.</Text>
        <Text style={[styles.bannerText, { color: colors.mutedForeground }]}>
          Release information is pulled from the live Park Collectors catalog.
        </Text>
      </View>
      {releases.isPending ? (
        <LoadingState label="Checking new releases…" />
      ) : releases.isError ? (
        <ErrorState onRetry={() => void releases.refetch()} />
      ) : releases.data.length === 0 ? (
        <EmptyState title="No new releases right now" detail="Check back as new park designs are added." />
      ) : (
        <View style={styles.list}>
          {releases.data.map((bucket) => <BucketCard key={bucket.id} bucket={bucket} />)}
        </View>
      )}
    </AppPage>
  );
}

const styles = StyleSheet.create({
  banner: { padding: 17, borderWidth: 1, borderRadius: 18, gap: 7 },
  bannerEyebrow: { fontSize: 9, letterSpacing: 1.4, fontWeight: '800' },
  bannerTitle: { fontFamily: 'Georgia', fontSize: 19, lineHeight: 25 },
  bannerText: { fontSize: 12, lineHeight: 18 },
  list: { gap: 12, paddingBottom: 12 },
});
