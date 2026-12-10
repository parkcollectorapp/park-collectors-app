import React, { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Redirect, useRouter } from 'expo-router';
import { useAuth, useUser } from '@clerk/expo';
import { useQueryClient } from '@tanstack/react-query';
import {
  getGetMyProfileQueryKey,
  useGetMyProfile,
  useSaveMyProfile,
  type ProfileInput,
} from '@workspace/api-client-react';
import {
  CHECKBOX_ACCEPTANCE_EVIDENCE,
  TERMS_DOCUMENTS,
  TERMS_VERSION,
} from '@workspace/api-zod/membership-terms';
import { AppPage } from '@/components/AppPage';
import { BrandHeader } from '@/components/BrandHeader';
import { MembershipAgreementReview } from '@/components/MembershipAgreementReview';
import { ErrorState, LoadingState } from '@/components/QueryState';
import { useColors } from '@/hooks/useColors';
import { openWebsite } from '@/lib/website';

const FACEBOOK_GROUP_URL = 'https://www.facebook.com/groups/895327649867493';
type MemberType = NonNullable<ProfileInput['memberType']>;

const memberTypes: { value: MemberType; title: string; description: string }[] = [
  { value: 'Collector', title: 'Collector', description: 'I collect and trade park keepsakes.' },
  { value: 'Admirer', title: 'Admirer', description: 'I enjoy browsing the collector community.' },
  { value: 'Disney Shopper', title: 'Shopper / Reseller', description: 'I shop for collectors and resell items.' },
];

export default function ProfileSetupScreen() {
  const colors = useColors();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { isLoaded, isSignedIn } = useAuth();
  const { user } = useUser();
  const userId = user?.id;
  const profileQueryKey = [...getGetMyProfileQueryKey(), userId ?? 'anonymous'];
  const profile = useGetMyProfile({
    query: {
      enabled: isLoaded && Boolean(isSignedIn && userId),
      queryKey: profileQueryKey,
      retry: false,
      staleTime: 0,
    },
  });
  const save = useSaveMyProfile();
  const [name, setName] = useState('');
  const [nameEdited, setNameEdited] = useState(false);
  const [phone, setPhone] = useState('');
  const [memberType, setMemberType] = useState<MemberType | ''>('');
  const [groupConfirmed, setGroupConfirmed] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [feedback, setFeedback] = useState('');
  const nameValue = nameEdited ? name : name || user?.fullName || '';

  if (!isLoaded) return <LoadingState label="Preparing your profile…" />;
  if (!isSignedIn) return <Redirect href="/sign-in" />;
  if (!userId) return <LoadingState label="Loading your account…" />;
  if (profile.isPending) return <LoadingState label="Checking your collector profile…" />;
  if (profile.data) return <Redirect href="/(tabs)" />;
  if (profile.isError && (profile.error as { status?: number }).status !== 404) {
    return <AppPage contentStyle={styles.center}><ErrorState onRetry={() => void profile.refetch()} /></AppPage>;
  }

  const email = user?.primaryEmailAddress?.emailAddress ?? '';
  const phoneValue = phone.trim();
  const canSave =
    nameValue.trim().length > 0 &&
    nameValue.trim().length <= 120 &&
    phoneValue.length >= 5 &&
    phoneValue.length <= 40 &&
    Boolean(memberType && groupConfirmed && termsAccepted && email);

  const saveProfile = () => {
    if (!canSave || !memberType || !userId || save.isPending) return;
    setFeedback('');
    save.mutate({
      data: {
        name: nameValue.trim(),
        phone: phoneValue,
        groupConfirmed: true,
        memberType,
        shareCollection: true,
        wishlistPrivate: false,
        showContact: false,
        releaseEmails: true,
        tradingPolicyAccepted: true,
        tradingPolicyVersion: TERMS_VERSION,
        tradingPolicySignature: CHECKBOX_ACCEPTANCE_EVIDENCE,
        acceptedPolicyIds: TERMS_DOCUMENTS.map((document) => document.id),
      },
    }, {
      onSuccess: (savedProfile) => {
        queryClient.setQueryData(profileQueryKey, savedProfile);
        void queryClient.invalidateQueries();
        router.replace('/(tabs)');
      },
      onError: (error) => {
        const message = (error as { data?: { error?: string } }).data?.error;
        setFeedback(message ?? 'Your profile could not be saved. Please try again.');
      },
    });
  };

  return (
    <AppPage contentStyle={styles.page} keyboardAware>
      <BrandHeader title="Complete your collector profile" subtitle="One more step before you can browse as a member." />
      <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <View style={[styles.notice, { backgroundColor: colors.secondary, borderColor: colors.border }]}>
          <Text style={[styles.sectionTitle, { color: colors.foreground }]}>Join our collector group</Text>
          <Text style={[styles.body, { color: colors.mutedForeground }]}>
            New accounts are for people in the Facebook community. We ask you to confirm membership, but cannot verify it.
          </Text>
          <Pressable
            accessibilityRole="link"
            testID="profile-open-facebook-group"
            onPress={() => void Linking.openURL(FACEBOOK_GROUP_URL).catch(() => setFeedback('The group link could not be opened.'))}
          >
            <Text style={[styles.link, { color: colors.primary }]}>Open the Facebook group</Text>
          </Pressable>
        </View>

        <Text style={[styles.label, { color: colors.foreground }]}>Your name</Text>
        <TextInput
          accessibilityLabel="Your name"
          testID="profile-name"
          value={nameValue}
          onChangeText={(value) => { setName(value); setNameEdited(true); }}
          placeholder="Name shown to members"
          placeholderTextColor={colors.mutedForeground}
          autoComplete="name"
          textContentType="name"
          maxLength={120}
          style={[styles.input, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.input }]}
        />

        <Text style={[styles.label, { color: colors.foreground }]}>Verified email address</Text>
        <View style={[styles.readOnlyField, { borderColor: colors.border, backgroundColor: colors.input }]}>
          <Text style={[styles.body, { color: colors.foreground }]}>{email || 'A verified email is required.'}</Text>
        </View>

        <Text style={[styles.label, { color: colors.foreground }]}>Phone number</Text>
        <TextInput
          accessibilityLabel="Phone number"
          testID="profile-phone"
          value={phone}
          onChangeText={setPhone}
          placeholder="Phone number"
          placeholderTextColor={colors.mutedForeground}
          keyboardType="phone-pad"
          autoComplete="tel"
          textContentType="telephoneNumber"
          maxLength={40}
          style={[styles.input, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.input }]}
        />
        <Text style={[styles.help, { color: colors.mutedForeground }]}>Your contact information stays hidden unless you opt in later.</Text>

        <Text style={[styles.label, { color: colors.foreground }]}>Member type</Text>
        <View style={styles.choices}>
          {memberTypes.map((choice) => {
            const selected = memberType === choice.value;
            return (
              <Pressable
                key={choice.value}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                testID={`profile-member-type-${choice.value.toLowerCase().replaceAll(' ', '-')}`}
                onPress={() => setMemberType(choice.value)}
                style={[
                  styles.choice,
                  { backgroundColor: selected ? colors.secondary : colors.input, borderColor: selected ? colors.primary : colors.border },
                ]}
              >
                <Text style={[styles.choiceTitle, { color: colors.foreground }]}>{choice.title}</Text>
                <Text style={[styles.help, { color: colors.mutedForeground }]}>{choice.description}</Text>
              </Pressable>
            );
          })}
        </View>

        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: groupConfirmed }}
          testID="profile-group-confirmation"
          onPress={() => setGroupConfirmed((value) => !value)}
          style={styles.checkRow}
        >
          <View style={[styles.checkbox, { borderColor: groupConfirmed ? colors.primary : colors.mutedForeground, backgroundColor: groupConfirmed ? colors.primary : 'transparent' }]}>
            {groupConfirmed ? <Text style={[styles.checkmark, { color: colors.primaryForeground }]}>✓</Text> : null}
          </View>
          <Text style={[styles.body, styles.checkCopy, { color: colors.foreground }]}>
            I confirm that I am a member of the Facebook group. I understand the app cannot verify this.
          </Text>
        </Pressable>

        <MembershipAgreementReview
          checked={termsAccepted}
          onChange={setTermsAccepted}
          testIDPrefix="profile"
        />

        <Text style={[styles.help, { color: colors.mutedForeground }]}>
          Your collection and wishlist are shared with signed-in members by default. You can change privacy and email settings later.
        </Text>
        <Pressable accessibilityRole="button" onPress={() => void openWebsite('/privacy')}>
          <Text style={[styles.link, { color: colors.primary }]}>Read the privacy policy</Text>
        </Pressable>
        {feedback ? <Text accessibilityRole="alert" style={[styles.error, { color: colors.destructive }]}>{feedback}</Text> : null}
        <Pressable
          accessibilityRole="button"
          testID="save-profile-setup"
          onPress={saveProfile}
          disabled={!canSave || save.isPending}
          style={({ pressed }) => [
            styles.primaryButton,
            { backgroundColor: colors.primary, opacity: !canSave || save.isPending ? 0.55 : pressed ? 0.82 : 1 },
          ]}
        >
          <Text style={[styles.primaryText, { color: colors.primaryForeground }]}>
            {save.isPending ? 'Saving your profile…' : 'Accept and finish setup'}
          </Text>
        </Pressable>
      </View>
      <Pressable accessibilityRole="button" onPress={() => router.push('/account-deletion')} testID="profile-setup-account-deletion">
        <Text style={[styles.smallLink, { color: colors.mutedForeground }]}>Request account deletion</Text>
      </Pressable>
    </AppPage>
  );
}

const styles = StyleSheet.create({
  page: { gap: 15 },
  center: { justifyContent: 'center' },
  card: { borderWidth: 1, borderRadius: 20, padding: 18, gap: 11 },
  notice: { borderWidth: 1, borderRadius: 15, padding: 14, gap: 8 },
  sectionTitle: { fontFamily: 'Georgia', fontSize: 18, lineHeight: 24 },
  label: { fontSize: 12, fontWeight: '700', marginTop: 2 },
  body: { fontSize: 13, lineHeight: 19 },
  help: { fontSize: 11, lineHeight: 17 },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 13, paddingHorizontal: 13, fontSize: 14 },
  readOnlyField: { minHeight: 48, justifyContent: 'center', borderWidth: 1, borderRadius: 13, paddingHorizontal: 13 },
  choices: { gap: 8 },
  choice: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 3 },
  choiceTitle: { fontSize: 13, fontWeight: '700', lineHeight: 19 },
  link: { fontSize: 12, fontWeight: '700', paddingVertical: 4 },
  checkRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 6 },
  checkbox: { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  checkmark: { fontSize: 15, fontWeight: '900', lineHeight: 18 },
  checkCopy: { flex: 1 },
  error: { fontSize: 12, lineHeight: 18 },
  primaryButton: { minHeight: 50, borderRadius: 15, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14, marginTop: 4 },
  primaryText: { fontSize: 14, fontWeight: '800', textAlign: 'center' },
  smallLink: { fontSize: 11, textAlign: 'center', textDecorationLine: 'underline', paddingVertical: 5 },
});
