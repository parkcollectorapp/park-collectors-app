import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Redirect, useRouter } from 'expo-router';
import { useAuth, useUser } from '@clerk/expo';
import { useQueryClient } from '@tanstack/react-query';
import {
  getGetMyTermsAgreementQueryKey,
  useAcceptMembershipTerms,
  useGetMyTermsAgreement,
} from '@workspace/api-client-react';
import { CHECKBOX_ACCEPTANCE_EVIDENCE, TERMS_DOCUMENTS, TERMS_VERSION } from '@workspace/api-zod/membership-terms';
import { AppPage } from '@/components/AppPage';
import { BrandHeader } from '@/components/BrandHeader';
import { MembershipAgreementReview } from '@/components/MembershipAgreementReview';
import { ErrorState, LoadingState } from '@/components/QueryState';
import { useColors } from '@/hooks/useColors';

export default function TermsReviewScreen() {
  const colors = useColors();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { isLoaded, isSignedIn } = useAuth();
  const { user } = useUser();
  const userId = user?.id;
  const termsQueryKey = [...getGetMyTermsAgreementQueryKey(), userId ?? 'anonymous'];
  const terms = useGetMyTermsAgreement({
    query: {
      enabled: Boolean(isLoaded && isSignedIn && userId),
      queryKey: termsQueryKey,
      retry: false,
      staleTime: 0,
    },
  });
  const accept = useAcceptMembershipTerms();
  const [checked, setChecked] = useState(false);
  const [feedback, setFeedback] = useState('');

  if (!isLoaded) return <LoadingState label="Preparing your agreements…" />;
  if (!isSignedIn) return <Redirect href="/sign-in" />;
  if (!userId) return <LoadingState label="Loading your member account…" />;
  if (terms.isPending) return <LoadingState label="Checking your agreements…" />;
  if (terms.isError) {
    return <AppPage contentStyle={styles.center}><ErrorState onRetry={() => void terms.refetch()} /></AppPage>;
  }
  if (terms.data?.accepted) return <Redirect href="/(tabs)" />;

  const submit = () => {
    if (!checked || accept.isPending) return;
    setFeedback('');
    accept.mutate({
      data: {
        tradingPolicyAccepted: true,
        tradingPolicyVersion: TERMS_VERSION,
        tradingPolicySignature: CHECKBOX_ACCEPTANCE_EVIDENCE,
        acceptedPolicyIds: TERMS_DOCUMENTS.map((document) => document.id),
      },
    }, {
      onSuccess: (result) => {
        queryClient.setQueryData(termsQueryKey, result);
        router.replace('/(tabs)');
      },
      onError: (error) => {
        setFeedback(
          (error as { data?: { error?: string } }).data?.error ??
          'We could not save your agreement. Please try again.',
        );
      },
    });
  };

  return (
    <AppPage contentStyle={styles.page} keyboardAware>
      <BrandHeader title="Review your member agreements" subtitle="Your profile and collection remain saved while you review." />
      <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Text style={[styles.body, { color: colors.mutedForeground }]}>
          These agreements are required for member access. Please review the current version and accept all four before continuing.
        </Text>
        <MembershipAgreementReview checked={checked} onChange={setChecked} testIDPrefix="terms-review" />
        {feedback ? <Text accessibilityRole="alert" style={[styles.error, { color: colors.destructive }]}>{feedback}</Text> : null}
        <Pressable
          accessibilityRole="button"
          testID="accept-membership-terms"
          onPress={submit}
          disabled={!checked || accept.isPending}
          style={({ pressed }) => [
            styles.primaryButton,
            { backgroundColor: colors.primary, opacity: !checked || accept.isPending ? 0.55 : pressed ? 0.82 : 1 },
          ]}
        >
          <Text style={[styles.primaryText, { color: colors.primaryForeground }]}>
            {accept.isPending ? 'Saving your agreement…' : 'Agree and continue'}
          </Text>
        </Pressable>
      </View>
      <Pressable accessibilityRole="button" onPress={() => router.push('/account-deletion')} testID="terms-review-account-deletion">
        <Text style={[styles.link, { color: colors.mutedForeground }]}>Request account deletion</Text>
      </Pressable>
    </AppPage>
  );
}

const styles = StyleSheet.create({
  page: { gap: 15 },
  center: { justifyContent: 'center' },
  card: { borderWidth: 1, borderRadius: 20, padding: 18, gap: 12 },
  body: { fontSize: 13, lineHeight: 19 },
  error: { fontSize: 12, lineHeight: 18 },
  primaryButton: { minHeight: 50, borderRadius: 15, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 },
  primaryText: { fontSize: 14, fontWeight: '800', textAlign: 'center' },
  link: { fontSize: 11, textAlign: 'center', textDecorationLine: 'underline', paddingVertical: 5 },
});
