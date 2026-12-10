import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getGetBucketsQueryKey, useGetBuckets } from '@workspace/api-client-react';
import { AppPage } from '@/components/AppPage';
import { BrandHeader } from '@/components/BrandHeader';
import { BucketCard } from '@/components/BucketCard';
import { EmptyState, ErrorState, LoadingState } from '@/components/QueryState';
import { useColors } from '@/hooks/useColors';

export default function CatalogScreen() {
  const colors = useColors();
  const [search, setSearch] = useState('');
  const buckets = useGetBuckets({ query: { queryKey: getGetBucketsQueryKey(), staleTime: 60_000 } });
  const filtered = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    if (!term) return buckets.data ?? [];
    return (buckets.data ?? []).filter((bucket) =>
      [bucket.name, bucket.park, bucket.destination, ...bucket.characters, ...bucket.seasons, ...bucket.festivals]
        .filter(Boolean)
        .some((value) => value.toLocaleLowerCase().includes(term)),
    );
  }, [buckets.data, search]);

  return (
    <AppPage contentStyle={styles.pageContent}>
      <BrandHeader title="Collector catalog" subtitle="Find the design you remember." />
      <View style={[styles.searchWrap, { backgroundColor: colors.input, borderColor: colors.border }]}>
        <Ionicons name="search" size={18} color={colors.mutedForeground} />
        <TextInput
          accessibilityLabel="Search the catalog"
          testID="catalog-search"
          value={search}
          onChangeText={setSearch}
          placeholder="Search designs, parks, characters"
          placeholderTextColor={colors.mutedForeground}
          autoCapitalize="none"
          returnKeyType="search"
          style={[styles.searchInput, { color: colors.foreground }]}
        />
        {search ? <Text onPress={() => setSearch('')} style={[styles.clear, { color: colors.primary }]}>Clear</Text> : null}
      </View>
      {buckets.isPending ? (
        <LoadingState label="Loading bucket designs…" />
      ) : buckets.isError ? (
        <ErrorState onRetry={() => void buckets.refetch()} />
      ) : filtered.length === 0 ? (
        <EmptyState title="No matching designs" detail="Try a park, year, or character name." />
      ) : (
        <View style={styles.list}>
          <Text style={[styles.count, { color: colors.mutedForeground }]}>
            {filtered.length.toLocaleString()} {filtered.length === 1 ? 'design' : 'designs'}
          </Text>
          {filtered.map((item) => <BucketCard key={item.id} bucket={item} />)}
        </View>
      )}
    </AppPage>
  );
}

const styles = StyleSheet.create({
  pageContent: { gap: 15 },
  searchWrap: { height: 48, borderWidth: 1, borderRadius: 15, paddingHorizontal: 13, flexDirection: 'row', alignItems: 'center', gap: 9 },
  searchInput: { flex: 1, height: '100%', fontSize: 13 },
  clear: { fontSize: 12, fontWeight: '700', padding: 5 },
  count: { fontSize: 11, paddingHorizontal: 2, paddingBottom: 1 },
  list: { gap: 12, paddingBottom: 12 },
});
