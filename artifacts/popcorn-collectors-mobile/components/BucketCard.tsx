import React, { useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Link } from 'expo-router';
import type { Bucket } from '@workspace/api-client-react';
import { useBucketImageSource } from '@/hooks/useBucketImage';
import { useColors } from '@/hooks/useColors';

export function BucketCard({ bucket }: { bucket: Bucket }) {
  const colors = useColors();
  const imageSource = useBucketImageSource(bucket.imageUrl);
  const [imageFailed, setImageFailed] = useState(false);
  useEffect(() => {
    setImageFailed(false);
  }, [bucket.id]);
  const location = [bucket.park, bucket.destination].filter(Boolean).join(' · ');

  return (
    <Link href={{ pathname: '/bucket/[id]', params: { id: bucket.id } }} asChild>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`View ${bucket.name}`}
        testID={`bucket-card-${bucket.id}`}
        style={({ pressed }) => [
          styles.card,
          {
            backgroundColor: colors.card,
            borderColor: colors.border,
            opacity: pressed ? 0.84 : 1,
            transform: [{ scale: pressed ? 0.985 : 1 }],
          },
        ]}
      >
        <View style={[styles.imageFrame, { backgroundColor: '#101127' }]}>
          {imageSource && !imageFailed ? (
            <Image source={imageSource} style={styles.image} resizeMode="contain" onError={() => setImageFailed(true)} />
          ) : (
            <Text style={[styles.imageFallback, { color: colors.primary }]}>THE PARK COLLECTORS</Text>
          )}
        </View>
        <View style={styles.copy}>
          <View style={styles.titleRow}>
            <Text style={[styles.name, { color: colors.foreground }]} numberOfLines={2}>
              {bucket.name}
            </Text>
            {bucket.isNew ? <Text style={[styles.badge, { color: colors.primary }]}>NEW</Text> : null}
          </View>
          <Text style={[styles.meta, { color: colors.mutedForeground }]} numberOfLines={1}>
            {location || 'Park release'} · {bucket.year}
          </Text>
        </View>
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  card: {
    overflow: 'hidden',
    borderWidth: 1,
    borderRadius: 18,
  },
  imageFrame: {
    width: '100%',
    height: 174,
    padding: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  image: { width: '100%', height: '100%' },
  imageFallback: { fontSize: 11, letterSpacing: 1.4, fontWeight: '700' },
  copy: { paddingHorizontal: 14, paddingVertical: 13, gap: 6 },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  name: { flex: 1, fontSize: 15, lineHeight: 20, fontWeight: '700' },
  badge: { fontSize: 9, fontWeight: '800', letterSpacing: 1, paddingTop: 3 },
  meta: { fontSize: 11, lineHeight: 16 },
});
