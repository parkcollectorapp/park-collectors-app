import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'react-native';
import { Link } from 'expo-router';
import type { Listing } from '@workspace/api-client-react';
import { useColors } from '@/hooks/useColors';
import { formatMoney, listingTitle, useListingImageSource } from '@/lib/marketplace';

export function ListingCard({ listing, isOwn }: { listing: Listing; isOwn?: boolean }) {
  const colors = useColors();
  const photo = listing.photoUrls?.[0];
  const imageSource = useListingImageSource(photo);
  const typeLabel = listing.type === 'trade' ? 'TRADE' : listing.type === 'both' ? 'SALE / TRADE' : 'FOR SALE';

  return (
    <Link href={{ pathname: '/listing/[id]', params: { id: listing.id } }} asChild>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`View listing ${listingTitle(listing)}`}
        testID={`listing-card-${listing.id}`}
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
          {photo && imageSource ? (
            <Image source={imageSource} style={styles.image} resizeMode="contain" />
          ) : (
            <Text style={[styles.imageFallback, { color: colors.primary }]}>THE PARK COLLECTORS</Text>
          )}
        </View>
        <View style={styles.copy}>
          <View style={styles.titleRow}>
            <Text style={[styles.name, { color: colors.foreground }]} numberOfLines={2}>
              {listingTitle(listing)}
            </Text>
            <Text style={[styles.price, { color: colors.primary }]}>{formatMoney(listing.price)}</Text>
          </View>
          <Text style={[styles.meta, { color: colors.mutedForeground }]} numberOfLines={1}>
            {listing.condition} · Seller {listing.memberName}
            {listing.park ? ` · ${listing.park}` : ''}
          </Text>
          <View style={styles.badgeRow}>
            <Text style={[styles.badge, { color: colors.primary }]}>{typeLabel}</Text>
            {isOwn ? <Text style={[styles.badge, { color: colors.mutedForeground }]}>YOUR LISTING</Text> : null}
            {listing.quantityAvailable !== undefined && listing.quantityAvailable > 1 ? (
              <Text style={[styles.badge, { color: colors.mutedForeground }]}>{listing.quantityAvailable} AVAILABLE</Text>
            ) : null}
          </View>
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
  price: { fontSize: 15, lineHeight: 20, fontWeight: '800' },
  meta: { fontSize: 11, lineHeight: 16 },
  badgeRow: { flexDirection: 'row', gap: 10 },
  badge: { fontSize: 9, fontWeight: '800', letterSpacing: 1 },
});
