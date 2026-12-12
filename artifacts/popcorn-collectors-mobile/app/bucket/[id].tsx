import React from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { getGetBucketQueryKey, useGetBucket } from '@workspace/api-client-react';
import { useAuth } from '@clerk/expo';
import { Redirect } from 'expo-router';
import { LoadingState, ErrorState } from '@/components/QueryState';
import { useColors } from '@/hooks/useColors';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Platform } from 'react-native';

const GUIDE_HEADINGS = new Set([
  "Collector's Snapshot",
  'One-Liner',
  'The Story',
  'Design Highlights',
  'Why This Bucket Matters',
  'Did You Know?',
  'Buying Checklist',
  'Preservation Tips',
  'Display Tips',
  "Collector's Score",
  'Estimated Market Value',
  'Source Note',
]);

function CollectorGuide({ story, colors }: { story: string; colors: ReturnType<typeof useColors> }) {
  const blocks = story.trim().split(/\n\s*\n+/).map(block => block.trim()).filter(Boolean);
  return (
    <View style={[styles.guide, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <Text style={[styles.label, { color: colors.primary }]}>COLLECTOR GUIDE</Text>
      {blocks.map((block, index) => {
        if (GUIDE_HEADINGS.has(block)) {
          return <Text key={`heading-${index}`} style={[styles.guideHeading, { color: colors.foreground }]}>{block}</Text>;
        }
        const lines = block.split('\n').map(line => line.trim()).filter(Boolean);
        if (lines.length && lines.every(line => line.startsWith('- '))) {
          return (
            <View key={`list-${index}`} style={styles.guideList}>
              {lines.map((line, lineIndex) => (
                <View key={`item-${lineIndex}`} style={styles.guideBulletRow}>
                  <Text style={[styles.guideBullet, { color: colors.primary }]}>•</Text>
                  <Text style={[styles.guideParagraph, { color: colors.foreground }]}>{line.slice(2)}</Text>
                </View>
              ))}
            </View>
          );
        }
        return <Text key={`paragraph-${index}`} style={[styles.guideParagraph, { color: colors.foreground }]}>{block}</Text>;
      })}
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
          testID="bucket-detail-back"
          onPress={() => router.back()}
          style={({ pressed }) => [styles.back, { borderColor: colors.border, opacity: pressed ? 0.7 : 1 }]}
        >
          <Ionicons name="arrow-back" size={18} color={colors.primary} />
          <Text style={{ color: colors.foreground, fontWeight: '700' }}>Back to catalog</Text>
        </Pressable>
        {bucket.isPending ? (
          <LoadingState label="Opening this design…" />
        ) : bucket.isError ? (
          <ErrorState onRetry={() => void bucket.refetch()} />
        ) : (
          <>
            <View style={[styles.imageFrame, { borderColor: colors.border }]}>
              {bucket.data.imageUrl ? (
                <Image source={{ uri: bucket.data.imageUrl }} style={styles.image} resizeMode="contain" />
              ) : (
                <Ionicons name="sparkles" size={42} color={colors.primary} />
              )}
            </View>
            <Text style={[styles.title, { color: colors.foreground }]}>{bucket.data.name}</Text>
            <Text style={[styles.location, { color: colors.mutedForeground }]}>
              {[bucket.data.park, bucket.data.destination].filter(Boolean).join(' · ')} · {bucket.data.year}
            </Text>
            {bucket.data.releaseDate ? (
              <View style={[styles.info, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Text style={[styles.label, { color: colors.primary }]}>RELEASE DATE</Text>
                <Text style={[styles.body, { color: colors.foreground }]}>{bucket.data.releaseDate}</Text>
              </View>
            ) : null}
            {bucket.data.characters.length > 0 ? (
              <View style={[styles.info, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Text style={[styles.label, { color: colors.primary }]}>CHARACTERS</Text>
                <Text style={[styles.body, { color: colors.foreground }]}>{bucket.data.characters.join(', ')}</Text>
              </View>
            ) : null}
            {bucket.data.notes ? (
              <View style={[styles.info, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Text style={[styles.label, { color: colors.primary }]}>COLLECTOR NOTES</Text>
                <Text style={[styles.body, { color: colors.foreground }]}>{bucket.data.notes}</Text>
              </View>
            ) : null}
            {bucket.data.rareFact ? (
              <View style={[styles.info, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Text style={[styles.label, { color: colors.primary }]}>RARE FACT</Text>
                <Text style={[styles.body, { color: colors.foreground }]}>{bucket.data.rareFact}</Text>
              </View>
            ) : null}
            {bucket.data.behindBucketStory ? (
              <CollectorGuide story={bucket.data.behindBucketStory} colors={colors} />
            ) : null}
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
  title: { fontFamily: 'Georgia', fontSize: 26, lineHeight: 33, marginTop: 2 },
  location: { fontSize: 13, lineHeight: 19 },
  info: { padding: 15, gap: 6, borderWidth: 1, borderRadius: 16 },
  label: { fontSize: 9, letterSpacing: 1.25, fontWeight: '800' },
  body: { fontSize: 13, lineHeight: 20 },
  guide: { padding: 16, gap: 12, borderWidth: 1, borderRadius: 16 },
  guideHeading: { fontFamily: 'Georgia', fontSize: 17, lineHeight: 23, marginTop: 4 },
  guideList: { gap: 8 },
  guideBulletRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  guideBullet: { fontSize: 15, lineHeight: 22, fontWeight: '700' },
  guideParagraph: { flex: 1, fontSize: 14, lineHeight: 21 },
});
