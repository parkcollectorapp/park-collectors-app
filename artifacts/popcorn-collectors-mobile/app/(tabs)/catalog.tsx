import React, { useEffect, useMemo, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import {
  getGetBucketsQueryKey,
  getGetReferenceCatalogAdditionsQueryKey,
  useGetBuckets,
  useGetReferenceCatalogAdditions,
} from '@workspace/api-client-react';
import { AppPage } from '@/components/AppPage';
import { BrandHeader } from '@/components/BrandHeader';
import { BucketCard } from '@/components/BucketCard';
import { ReferenceCard } from '@/components/ReferenceCard';
import { ReleasesFeed } from '@/components/ReleasesFeed';
import { EmptyState, ErrorState, LoadingState } from '@/components/QueryState';
import { useBucketImageSource } from '@/hooks/useBucketImage';
import { useColors } from '@/hooks/useColors';
import {
  collectorCategories,
  collectorCategoryCoverImages,
  referenceCatalogWithAdditions,
  type CollectorCategory,
  type ReferenceCategoryKey,
} from '@/lib/referenceCatalog';

type CatalogView = 'catalog' | 'releases';
const PAGE_SIZE = 60;

function CategoryCard({
  categoryKey,
  label,
  count,
  description,
  coverUrl,
  onPress,
}: {
  categoryKey: CollectorCategory;
  label: string;
  count: number | undefined;
  description: string;
  coverUrl: string | undefined;
  onPress: () => void;
}) {
  const colors = useColors();
  const imageSource = useBucketImageSource(coverUrl);
  const [imageFailed, setImageFailed] = useState(false);
  useEffect(() => {
    setImageFailed(false);
  }, [coverUrl]);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Browse the ${label} catalog`}
      testID={`catalog-category-${categoryKey}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.categoryCard,
        {
          backgroundColor: colors.card,
          borderColor: colors.border,
          opacity: pressed ? 0.84 : 1,
          transform: [{ scale: pressed ? 0.985 : 1 }],
        },
      ]}
    >
      <View style={[styles.categoryImageFrame, { backgroundColor: '#101127' }]}>
        {imageSource && !imageFailed ? (
          <Image source={imageSource} style={styles.categoryImage} resizeMode="contain" onError={() => setImageFailed(true)} />
        ) : (
          <Text style={[styles.imageFallback, { color: colors.primary }]}>THE PARK COLLECTORS</Text>
        )}
      </View>
      <View style={styles.categoryCopy}>
        <Text style={[styles.categoryLabel, { color: colors.foreground }]}>{label}</Text>
        <Text style={[styles.categoryCount, { color: colors.primary }]}>
          {count === undefined ? '—' : `${count.toLocaleString()} ${count === 1 ? 'design' : 'designs'}`}
        </Text>
        <Text style={[styles.categoryDescription, { color: colors.mutedForeground }]} numberOfLines={2}>
          {description}
        </Text>
      </View>
    </Pressable>
  );
}

export default function CatalogScreen() {
  const colors = useColors();
  const params = useLocalSearchParams<{ view?: string }>();
  const [view, setView] = useState<CatalogView>('catalog');
  useEffect(() => {
    if (params.view === 'releases') setView('releases');
    else if (params.view === 'catalog') setView('catalog');
  }, [params.view]);

  const [category, setCategory] = useState<CollectorCategory | null>(null);
  const [search, setSearch] = useState('');
  const [announcedOnly, setAnnouncedOnly] = useState(false);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  useEffect(() => {
    setSearch('');
    setAnnouncedOnly(false);
    setVisibleCount(PAGE_SIZE);
  }, [category]);
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [search, announcedOnly]);

  const buckets = useGetBuckets({ query: { queryKey: getGetBucketsQueryKey(), staleTime: 60_000 } });
  const additions = useGetReferenceCatalogAdditions({
    query: { queryKey: getGetReferenceCatalogAdditionsQueryKey(), staleTime: 60_000 },
  });
  const referenceItems = useMemo(() => referenceCatalogWithAdditions(additions.data), [additions.data]);
  const covers = useMemo(
    () => collectorCategoryCoverImages(buckets.data, referenceItems),
    [buckets.data, referenceItems],
  );
  const counts = useMemo(() => {
    const result = {} as Record<CollectorCategory, number | undefined>;
    result.buckets = buckets.data?.length;
    for (const entry of collectorCategories) {
      if (entry.key === 'buckets') continue;
      result[entry.key] = additions.isPending
        ? undefined
        : referenceItems.filter((item) => item.category === entry.key).length;
    }
    return result;
  }, [buckets.data, referenceItems, additions.isPending]);

  const filteredBuckets = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    if (!term) return buckets.data ?? [];
    return (buckets.data ?? []).filter((bucket) =>
      [bucket.name, bucket.park, bucket.destination, ...bucket.characters, ...bucket.seasons, ...bucket.festivals]
        .filter(Boolean)
        .some((value) => value.toLocaleLowerCase().includes(term)),
    );
  }, [buckets.data, search]);

  const referenceCategory = category && category !== 'buckets' ? (category as ReferenceCategoryKey) : null;
  const filteredReference = useMemo(() => {
    if (!referenceCategory) return [];
    const term = search.trim().toLocaleLowerCase();
    return referenceItems.filter(
      (item) =>
        item.category === referenceCategory &&
        (!announcedOnly || Boolean(item.releaseStatus)) &&
        (!term ||
          [item.name, item.location, item.notes, item.sourceTitle, ...item.resorts]
            .join(' ')
            .toLocaleLowerCase()
            .includes(term)),
    );
  }, [referenceItems, referenceCategory, search, announcedOnly]);

  const segment = (value: CatalogView, label: string) => {
    const active = view === value;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected: active }}
        testID={`catalog-view-${value}`}
        onPress={() => setView(value)}
        style={[styles.segmentButton, active ? { backgroundColor: colors.primary } : { backgroundColor: 'transparent' }]}
      >
        <Text style={[styles.segmentLabel, { color: active ? colors.primaryForeground : colors.mutedForeground }]}>
          {label}
        </Text>
      </Pressable>
    );
  };

  const categoryHeader = (label: string) => (
    <View style={styles.categoryHeader}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Back to all catalogs"
        testID="catalog-back-categories"
        onPress={() => setCategory(null)}
        style={({ pressed }) => [styles.backButton, { borderColor: colors.border, opacity: pressed ? 0.7 : 1 }]}
      >
        <Ionicons name="arrow-back" size={16} color={colors.primary} />
        <Text style={{ color: colors.foreground, fontWeight: '700', fontSize: 13 }}>Catalogs</Text>
      </Pressable>
      <Text style={[styles.categoryTitle, { color: colors.foreground }]}>{label}</Text>
    </View>
  );

  const searchBox = (testID: string, placeholder: string) => (
    <View style={[styles.searchWrap, { backgroundColor: colors.input, borderColor: colors.border }]}>
      <Ionicons name="search" size={18} color={colors.mutedForeground} />
      <TextInput
        accessibilityLabel="Search the catalog"
        testID={testID}
        value={search}
        onChangeText={setSearch}
        placeholder={placeholder}
        placeholderTextColor={colors.mutedForeground}
        autoCapitalize="none"
        returnKeyType="search"
        style={[styles.searchInput, { color: colors.foreground }]}
      />
      {search ? (
        <Text onPress={() => setSearch('')} style={[styles.clear, { color: colors.primary }]}>
          Clear
        </Text>
      ) : null}
    </View>
  );

  return (
    <AppPage contentStyle={styles.pageContent}>
      <BrandHeader title="Collector catalog" subtitle="Find the design you remember." />
      <View style={[styles.segmentWrap, { backgroundColor: colors.input, borderColor: colors.border }]}>
        {segment('catalog', 'Catalog')}
        {segment('releases', 'New releases')}
      </View>
      {view === 'releases' ? (
        <ReleasesFeed />
      ) : category === null ? (
        <>
          <Text style={[styles.chooserIntro, { color: colors.mutedForeground }]}>
            Select the kind of park-day collectible you want to explore.
          </Text>
          <View style={styles.categoryGrid}>
            {collectorCategories.map((entry) => (
              <CategoryCard
                key={entry.key}
                categoryKey={entry.key}
                label={entry.label}
                count={counts[entry.key]}
                description={
                  entry.key === 'buckets'
                    ? 'Browse the popcorn bucket catalog, with release history and collector details.'
                    : counts[entry.key]
                      ? `Researched ${entry.label.toLowerCase()} with sources.`
                      : `The ${entry.label.toLowerCase()} reference catalog is being researched.`
                }
                coverUrl={covers[entry.key]}
                onPress={() => setCategory(entry.key)}
              />
            ))}
          </View>
        </>
      ) : category === 'buckets' ? (
        <>
          {categoryHeader('Buckets')}
          {searchBox('catalog-search', 'Search designs, parks, characters')}
          {buckets.isPending ? (
            <LoadingState label="Loading bucket designs…" />
          ) : buckets.isError ? (
            <ErrorState onRetry={() => void buckets.refetch()} />
          ) : filteredBuckets.length === 0 ? (
            <EmptyState title="No matching designs" detail="Try a park, year, or character name." />
          ) : (
            <View style={styles.list}>
              <Text style={[styles.count, { color: colors.mutedForeground }]}>
                {filteredBuckets.length.toLocaleString()} {filteredBuckets.length === 1 ? 'design' : 'designs'}
              </Text>
              {filteredBuckets.map((item) => <BucketCard key={item.id} bucket={item} />)}
            </View>
          )}
        </>
      ) : (
        <>
          {categoryHeader(collectorCategories.find((entry) => entry.key === category)?.label ?? 'Catalog')}
          {searchBox(`catalog-search-${category}`, 'Search by name, park, or source')}
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: announcedOnly }}
            testID="catalog-new-releases-toggle"
            onPress={() => setAnnouncedOnly((current) => !current)}
            style={[
              styles.toggleChip,
              {
                borderColor: colors.border,
                backgroundColor: announcedOnly ? colors.primary : colors.card,
              },
            ]}
          >
            <Ionicons
              name={announcedOnly ? 'checkmark-circle' : 'sparkles-outline'}
              size={15}
              color={announcedOnly ? colors.primaryForeground : colors.primary}
            />
            <Text
              style={[
                styles.toggleChipLabel,
                { color: announcedOnly ? colors.primaryForeground : colors.foreground },
              ]}
            >
              New releases
            </Text>
          </Pressable>
          {additions.isError ? (
            <Text style={[styles.note, { color: colors.mutedForeground }]}>
              Live additions couldn’t load — showing the researched catalog.
            </Text>
          ) : null}
          {filteredReference.length === 0 ? (
            <EmptyState title="No matching items" detail="Try a name, park, or source." />
          ) : (
            <View style={styles.list}>
              <Text style={[styles.count, { color: colors.mutedForeground }]}>
                {filteredReference.length.toLocaleString()} {filteredReference.length === 1 ? 'item' : 'items'}
              </Text>
              {filteredReference.slice(0, visibleCount).map((item) => <ReferenceCard key={item.id} item={item} />)}
              {filteredReference.length > visibleCount ? (
                <Pressable
                  accessibilityRole="button"
                  testID="catalog-show-more"
                  onPress={() => setVisibleCount((current) => current + PAGE_SIZE)}
                  style={({ pressed }) => [
                    styles.showMore,
                    { borderColor: colors.border, backgroundColor: colors.card, opacity: pressed ? 0.8 : 1 },
                  ]}
                >
                  <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 13 }}>
                    Show more ({(filteredReference.length - visibleCount).toLocaleString()} more)
                  </Text>
                </Pressable>
              ) : null}
            </View>
          )}
        </>
      )}
    </AppPage>
  );
}

const styles = StyleSheet.create({
  pageContent: { gap: 15 },
  segmentWrap: { flexDirection: 'row', borderWidth: 1, borderRadius: 15, padding: 4, gap: 4 },
  segmentButton: { flex: 1, minHeight: 42, borderRadius: 11, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  segmentLabel: { fontSize: 13, fontWeight: '700' },
  chooserIntro: { fontSize: 12, lineHeight: 18 },
  categoryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingBottom: 12 },
  categoryCard: { width: '48%', overflow: 'hidden', borderWidth: 1, borderRadius: 18 },
  categoryImageFrame: { width: '100%', height: 128, padding: 8, alignItems: 'center', justifyContent: 'center' },
  categoryImage: { width: '100%', height: '100%' },
  imageFallback: { fontSize: 9, letterSpacing: 1.2, fontWeight: '700', textAlign: 'center' },
  categoryCopy: { paddingHorizontal: 11, paddingVertical: 10, gap: 3 },
  categoryLabel: { fontSize: 14, fontWeight: '700' },
  categoryCount: { fontSize: 11, fontWeight: '700' },
  categoryDescription: { fontSize: 10, lineHeight: 14 },
  categoryHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  backButton: { minHeight: 38, flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 11, borderWidth: 1, borderRadius: 12 },
  categoryTitle: { fontFamily: 'Georgia', fontSize: 21 },
  searchWrap: { height: 48, borderWidth: 1, borderRadius: 15, paddingHorizontal: 13, flexDirection: 'row', alignItems: 'center', gap: 9 },
  searchInput: { flex: 1, height: '100%', fontSize: 13 },
  clear: { fontSize: 12, fontWeight: '700', padding: 5 },
  toggleChip: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 38, paddingHorizontal: 13, borderWidth: 1, borderRadius: 999 },
  toggleChipLabel: { fontSize: 12, fontWeight: '700' },
  note: { fontSize: 11, lineHeight: 16 },
  count: { fontSize: 11, paddingHorizontal: 2, paddingBottom: 1 },
  list: { gap: 12, paddingBottom: 12 },
  showMore: { minHeight: 46, borderWidth: 1, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
});
