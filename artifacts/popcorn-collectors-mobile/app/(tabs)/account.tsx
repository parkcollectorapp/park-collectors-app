import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useClerk, useUser } from '@clerk/expo';
import { useQueryClient } from '@tanstack/react-query';
import { getGetMyProfileQueryKey, useGetMyProfile } from '@workspace/api-client-react';
import { AppPage } from '@/components/AppPage';
import { BrandHeader } from '@/components/BrandHeader';
import { ErrorState, LoadingState } from '@/components/QueryState';
import { useColors } from '@/hooks/useColors';
import { openWebsite } from '@/lib/website';

export default function AccountScreen() {
  const colors = useColors();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { signOut } = useClerk();
  const { user } = useUser();
  const userId = user?.id;
  const profile = useGetMyProfile({
    query: {
      queryKey: [...getGetMyProfileQueryKey(), userId ?? 'anonymous'],
      enabled: Boolean(userId),
      retry: false,
      staleTime: 60_000,
    },
  });

  const handleSignOut = async () => {
    await signOut();
    queryClient.clear();
    router.replace('/');
  };

  return (
    <AppPage contentStyle={styles.page}>
      <BrandHeader title="Your account" subtitle="Your member profile and privacy choices." />
      {profile.isPending ? <LoadingState label="Loading your account…" />
        : profile.isError ? <ErrorState onRetry={() => void profile.refetch()} />
          : profile.data ? (
            <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Text style={[styles.name, { color: colors.foreground }]}>{profile.data.name}</Text>
              <Text style={[styles.detail, { color: colors.mutedForeground }]}>{profile.data.email}</Text>
              <View style={[styles.memberType, { backgroundColor: colors.secondary, borderColor: colors.border }]}>
                <Text style={[styles.memberTypeText, { color: colors.foreground }]}>{profile.data.memberType ?? 'Member'}</Text>
              </View>
              <Text style={[styles.help, { color: colors.mutedForeground }]}>
                Joined {new Date(profile.data.joinedAt).toLocaleDateString()}. Your email and phone stay hidden unless you choose to share contact details.
              </Text>
            </View>
          ) : null}

      <Pressable
        accessibilityRole="button"
        testID="account-my-orders"
        onPress={() => router.push('/orders')}
        style={({ pressed }) => [styles.action, { backgroundColor: colors.secondary, borderColor: colors.border, opacity: pressed ? 0.82 : 1 }]}
      >
        <Text style={[styles.actionTitle, { color: colors.foreground }]}>My orders</Text>
        <Text style={[styles.help, { color: colors.mutedForeground }]}>Track purchases and sales, add tracking, and confirm delivery.</Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        testID="account-my-listings"
        onPress={() => router.push('/my-listings')}
        style={({ pressed }) => [styles.action, { backgroundColor: colors.secondary, borderColor: colors.border, opacity: pressed ? 0.82 : 1 }]}
      >
        <Text style={[styles.actionTitle, { color: colors.foreground }]}>My listings</Text>
        <Text style={[styles.help, { color: colors.mutedForeground }]}>See your marketplace listings and seller status.</Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        testID="account-manage-settings"
        onPress={() => void openWebsite('/account')}
        style={({ pressed }) => [styles.action, { backgroundColor: colors.secondary, borderColor: colors.border, opacity: pressed ? 0.82 : 1 }]}
      >
        <Text style={[styles.actionTitle, { color: colors.foreground }]}>Profile and privacy settings</Text>
        <Text style={[styles.help, { color: colors.mutedForeground }]}>Manage sharing, wishlists, and email preferences on the website.</Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        testID="account-request-deletion"
        onPress={() => router.push('/account-deletion')}
        style={({ pressed }) => [styles.action, { backgroundColor: colors.card, borderColor: colors.border, opacity: pressed ? 0.82 : 1 }]}
      >
        <Text style={[styles.actionTitle, { color: colors.foreground }]}>Request account deletion</Text>
        <Text style={[styles.help, { color: colors.mutedForeground }]}>The owner verifies and handles deletion manually; this app will not erase data automatically.</Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        testID="account-sign-out"
        onPress={() => void handleSignOut()}
        style={({ pressed }) => [styles.signOut, { borderColor: colors.border, opacity: pressed ? 0.75 : 1 }]}
      >
        <Text style={[styles.signOutText, { color: colors.primary }]}>Sign out</Text>
      </Pressable>
    </AppPage>
  );
}

const styles = StyleSheet.create({
  page: { paddingTop: 20, gap: 14 },
  card: { borderWidth: 1, borderRadius: 20, padding: 18, gap: 8 },
  name: { fontFamily: 'Georgia', fontSize: 23, lineHeight: 29 },
  detail: { fontSize: 13, lineHeight: 19 },
  memberType: { alignSelf: 'flex-start', borderWidth: 1, borderRadius: 999, paddingHorizontal: 11, paddingVertical: 5, marginTop: 3 },
  memberTypeText: { fontSize: 11, fontWeight: '700' },
  help: { fontSize: 11, lineHeight: 17 },
  action: { borderWidth: 1, borderRadius: 16, padding: 15, gap: 5 },
  actionTitle: { fontSize: 14, fontWeight: '700' },
  signOut: { minHeight: 46, borderWidth: 1, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  signOutText: { fontSize: 13, fontWeight: '800' },
});
