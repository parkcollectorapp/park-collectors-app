import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Redirect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@clerk/expo';
import { AppPage } from '@/components/AppPage';
import { useColors } from '@/hooks/useColors';

const logo = require('@/assets/images/collectors-logo.png');

export default function WelcomeScreen() {
  const colors = useColors();
  const router = useRouter();
  const { isLoaded, isSignedIn } = useAuth();

  if (isLoaded && isSignedIn) return <Redirect href="/(tabs)" />;

  return (
    <AppPage contentStyle={styles.page}>
      <View style={[styles.brandPanel, { borderColor: colors.border, backgroundColor: colors.card }]}>
        <Image source={logo} style={styles.logo} resizeMode="contain" accessibilityLabel="The Park Collectors App logo" />
        <Text style={[styles.title, { color: colors.foreground }]}>A little magic, kept close.</Text>
        <Text style={[styles.subtitle, { color: colors.mutedForeground }]}>
          A home for the park-day keepsakes you love.
        </Text>
      </View>

      <Pressable
        accessibilityRole="button"
        testID="welcome-sign-in"
        onPress={() => router.push('/sign-in')}
        style={({ pressed }) => [
          styles.primaryButton,
          { backgroundColor: colors.primary, opacity: pressed ? 0.82 : 1 },
        ]}
      >
        <Ionicons name="lock-open-outline" size={18} color={colors.primaryForeground} />
        <Text style={[styles.primaryText, { color: colors.primaryForeground }]}>Sign in</Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        testID="welcome-create-account"
        onPress={() => router.push('/sign-up')}
        style={({ pressed }) => [
          styles.secondaryButton,
          { borderColor: colors.border, backgroundColor: colors.secondary, opacity: pressed ? 0.8 : 1 },
        ]}
      >
        <Text style={[styles.secondaryText, { color: colors.foreground }]}>Create a free account</Text>
        <Ionicons name="open-outline" size={16} color={colors.primary} />
      </Pressable>
      <Text style={[styles.note, { color: colors.mutedForeground }]}>
        Create your account, verify your email, then set up your collector profile here.
      </Text>
      <Pressable
        accessibilityRole="button"
        testID="welcome-account-deletion"
        onPress={() => router.push('/account-deletion')}
      >
        <Text style={[styles.smallLink, { color: colors.mutedForeground }]}>Request account deletion</Text>
      </Pressable>
    </AppPage>
  );
}

const styles = StyleSheet.create({
  page: { justifyContent: 'center', gap: 16 },
  brandPanel: { alignItems: 'center', padding: 20, borderWidth: 1, borderRadius: 24, gap: 10 },
  logo: { width: 250, height: 250, borderRadius: 25 },
  title: { fontFamily: 'Georgia', fontSize: 26, lineHeight: 33, textAlign: 'center' },
  subtitle: { fontSize: 14, lineHeight: 20, textAlign: 'center' },
  primaryButton: { minHeight: 54, borderRadius: 16, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 9 },
  primaryText: { fontSize: 15, fontWeight: '800' },
  secondaryButton: { minHeight: 52, borderWidth: 1, borderRadius: 16, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  secondaryText: { fontSize: 14, fontWeight: '700' },
  note: { fontSize: 11, lineHeight: 17, textAlign: 'center', paddingHorizontal: 12 },
  smallLink: { fontSize: 11, textAlign: 'center', textDecorationLine: 'underline', paddingVertical: 4 },
});
