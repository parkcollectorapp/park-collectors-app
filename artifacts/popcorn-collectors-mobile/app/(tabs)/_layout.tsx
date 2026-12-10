import React from 'react';
import { Platform, Pressable, StyleSheet, Text, useColorScheme, View } from 'react-native';
import { useColors } from '@/hooks/useColors';
import { Feather } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { isLiquidGlassAvailable } from 'expo-glass-effect';
import { Redirect, Tabs } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import { SymbolView } from 'expo-symbols';
import { useAuth } from '@clerk/expo';
import { getGetMyProfileQueryKey, useGetMyProfile } from '@workspace/api-client-react';
import { AppPage } from '@/components/AppPage';
import { LoadingState } from '@/components/QueryState';
import { openWebsite } from '@/lib/website';

// IMPORTANT: iOS 26 uses NativeTabs for native tabs with liquid glass support.
// NativeTabs intentionally does NOT use custom design tokens — liquid glass
// is a system-level appearance provided by iOS and cannot be overridden.
// Custom brand colors are applied only on the ClassicTabLayout path (older iOS / Android / web).
function NativeTabLayout() {
  return (
    <NativeTabs>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Icon
          sf={{ default: 'house', selected: 'house.fill' }}
        />
        <NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="catalog">
        <NativeTabs.Trigger.Icon
          sf={{ default: 'square.grid.2x2', selected: 'square.grid.2x2.fill' }}
        />
        <NativeTabs.Trigger.Label>Catalog</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="releases">
        <NativeTabs.Trigger.Icon
          sf={{ default: 'sparkles', selected: 'sparkles' }}
        />
        <NativeTabs.Trigger.Label>Releases</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}

function ClassicTabLayout() {
  const colors = useColors();
  const colorScheme = useColorScheme();
  const isDark = colorScheme === 'dark';
  const isIOS = Platform.OS === 'ios';
  const isWeb = Platform.OS === 'web';

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.mutedForeground,
        headerShown: true,
        tabBarStyle: {
          position: 'absolute',
          backgroundColor: isIOS ? 'transparent' : colors.background,
          borderTopWidth: isWeb ? 1 : 0,
          borderTopColor: colors.border,
          elevation: 0,
          ...(isWeb ? { height: 84 } : {}),
        },
        tabBarBackground: () =>
          isIOS ? (
            <BlurView
              intensity={100}
              tint={isDark ? 'dark' : 'light'}
              style={StyleSheet.absoluteFill}
            />
          ) : isWeb ? (
            <View
              style={[
                StyleSheet.absoluteFill,
                { backgroundColor: colors.background },
              ]}
            />
          ) : null,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarIcon: ({ color, focused }) =>
            isIOS ? (
              <SymbolView name="house" tintColor={color} size={24} />
            ) : (
              <Feather
                name="home"
                size={22}
                color={focused ? colors.primary : colors.mutedForeground}
              />
            ),
        }}
      />
      <Tabs.Screen
        name="catalog"
        options={{
          title: 'Catalog',
          tabBarIcon: ({ color, focused }) => (
            <Feather name="grid" size={21} color={focused ? colors.primary : colors.mutedForeground} />
          ),
        }}
      />
      <Tabs.Screen
        name="releases"
        options={{
          title: 'Releases',
          tabBarIcon: ({ color, focused }) => (
            <Feather name="star" size={21} color={focused ? colors.primary : colors.mutedForeground} />
          ),
        }}
      />
    </Tabs>
  );
}

function ProfileRequiredScreen({ retry }: { retry: () => void }) {
  const colors = useColors();
  return (
    <AppPage contentStyle={styles.profilePage}>
      <View style={[styles.profileCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Text style={[styles.profileTitle, { color: colors.foreground }]}>Finish setting up your account</Text>
        <Text style={[styles.profileBody, { color: colors.mutedForeground }]}>
          Complete your collector profile on the website, then return here to browse your member catalog.
        </Text>
        <Pressable
          accessibilityRole="button"
          testID="open-profile-setup"
          onPress={() => void openWebsite('/')}
          style={({ pressed }) => [styles.profileButton, { backgroundColor: colors.primary, opacity: pressed ? 0.8 : 1 }]}
        >
          <Text style={[styles.profileButtonText, { color: colors.primaryForeground }]}>Open Park Collectors</Text>
        </Pressable>
        <Pressable accessibilityRole="button" testID="retry-profile" onPress={retry}>
          <Text style={[styles.profileRetry, { color: colors.primary }]}>Try again</Text>
        </Pressable>
      </View>
    </AppPage>
  );
}

function NativeTabsContent() {
  if (isLiquidGlassAvailable()) {
    return <NativeTabLayout />;
  }
  return <ClassicTabLayout />;
}

export default function TabLayout() {
  const { isLoaded, isSignedIn } = useAuth();
  const profile = useGetMyProfile({
    query: {
      enabled: isLoaded && Boolean(isSignedIn),
      queryKey: getGetMyProfileQueryKey(),
      retry: false,
      staleTime: 60_000,
    },
  });

  if (!isLoaded) return <LoadingState label="Preparing your collector app…" />;
  if (!isSignedIn) return <Redirect href="/sign-in" />;
  if (profile.isPending) return <LoadingState label="Loading your member profile…" />;
  if (profile.isError) return <ProfileRequiredScreen retry={() => void profile.refetch()} />;
  return <NativeTabsContent />;
}

const styles = StyleSheet.create({
  profilePage: { justifyContent: 'center' },
  profileCard: { borderWidth: 1, borderRadius: 20, padding: 20, gap: 12 },
  profileTitle: { fontFamily: 'Georgia', fontSize: 22, lineHeight: 29, textAlign: 'center' },
  profileBody: { fontSize: 13, lineHeight: 20, textAlign: 'center' },
  profileButton: { minHeight: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginTop: 5 },
  profileButtonText: { fontSize: 14, fontWeight: '800' },
  profileRetry: { fontSize: 12, fontWeight: '700', textAlign: 'center', paddingVertical: 6 },
});
