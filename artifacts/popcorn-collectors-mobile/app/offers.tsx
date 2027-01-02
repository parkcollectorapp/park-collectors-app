import React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { Redirect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@clerk/expo';
import { AppPage } from '@/components/AppPage';
import { BrandHeader } from '@/components/BrandHeader';
import { MarketplaceOffersPanel } from '@/components/MarketplaceOffers';
import { LoadingState } from '@/components/QueryState';
import { useColors } from '@/hooks/useColors';

export default function OffersScreen() {
  const colors = useColors();
  const router = useRouter();
  const { isLoaded, isSignedIn } = useAuth();

  if (!isLoaded) return <LoadingState label="Preparing your collector app…" />;
  if (!isSignedIn) return <Redirect href="/sign-in" />;

  return (
    <AppPage contentStyle={styles.pageContent}>
      <BrandHeader
        title="Marketplace offers"
        subtitle="Review offers and counteroffers sent to you or made by you. Choose an offer to accept, decline, counter, or check out."
      />
      <Pressable
        accessibilityRole="button"
        testID="offers-back"
        onPress={() => router.back()}
        style={({ pressed }) => [styles.back, { borderColor: colors.border, opacity: pressed ? 0.7 : 1 }]}
      >
        <Ionicons name="arrow-back" size={18} color={colors.primary} />
        <Text style={{ color: colors.foreground, fontWeight: '700' }}>Back</Text>
      </Pressable>
      <MarketplaceOffersPanel />
    </AppPage>
  );
}

const styles = StyleSheet.create({
  pageContent: { gap: 15 },
  back: { minHeight: 42, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, borderWidth: 1, borderRadius: 13 },
});
