import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth, useUser } from '@clerk/expo';
import {
  getGetMyAccountDeletionRequestsQueryKey,
  useGetMyAccountDeletionRequests,
  useRequestAccountDeletion,
} from '@workspace/api-client-react';
import type { AccountDeletionRequest } from '@workspace/api-client-react';
import { AppPage } from '@/components/AppPage';
import { BrandHeader } from '@/components/BrandHeader';
import { LoadingState } from '@/components/QueryState';
import { useColors } from '@/hooks/useColors';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const statusLabels: Record<AccountDeletionRequest['status'], string> = {
  received: 'Received — waiting for owner review',
  in_review: 'In review — the owner is checking your request',
  completed: 'Completed — see the owner’s response below',
  unable_to_verify: 'Unable to verify — contact the owner from your account email',
};

export default function AccountDeletionScreen() {
  const colors = useColors();
  const router = useRouter();
  const { isLoaded, isSignedIn } = useAuth();
  const { user } = useUser();
  const userId = user?.id;
  const [emailOverride, setEmailOverride] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [receipt, setReceipt] = useState('');
  const request = useRequestAccountDeletion();
  const email = emailOverride ?? user?.primaryEmailAddress?.emailAddress ?? '';
  const trimmedEmail = email.trim();
  const canSubmit = EMAIL_PATTERN.test(trimmedEmail) && trimmedEmail.length <= 254 && note.length <= 1000 && confirmed;
  const requests = useGetMyAccountDeletionRequests({
    query: {
      queryKey: [...getGetMyAccountDeletionRequestsQueryKey(), userId ?? 'anonymous'],
      enabled: Boolean(isLoaded && isSignedIn && userId),
      retry: 1,
      staleTime: 30_000,
    },
  });

  const submit = () => {
    if (!canSubmit || request.isPending) return;
    request.mutate({
      data: {
        email: trimmedEmail,
        confirmed: true,
        ...(note.trim() ? { note: note.trim() } : {}),
      },
    }, {
      onSuccess: (response) => {
        setReceipt(response.message);
        setNote('');
        setConfirmed(false);
        void requests.refetch();
      },
    });
  };

  return (
    <AppPage contentStyle={styles.page} keyboardAware>
      <BrandHeader title="Request account deletion" subtitle="Your account and data are not deleted immediately." />
      <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        {receipt ? (
          <View accessibilityRole="alert" testID="deletion-request-receipt" style={[styles.receipt, { borderColor: colors.border, backgroundColor: colors.secondary }]}>
            <Text style={[styles.receiptTitle, { color: colors.foreground }]}>Request received</Text>
            <Text style={[styles.body, { color: colors.foreground }]}>{receipt}</Text>
            <Text style={[styles.help, { color: colors.mutedForeground }]}>
              Your account has not been deleted. The owner will contact the email you provided to verify ownership before any manual deletion. Some records may be retained as required.
            </Text>
            <Pressable accessibilityRole="button" onPress={() => setReceipt('')} testID="deletion-submit-another">
              <Text style={[styles.link, { color: colors.primary }]}>Submit another request</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <Text style={[styles.body, { color: colors.foreground }]}>
              Send a request to the owner. They will contact you to verify that you own the account, then handle deletion manually. Submitting this form does not delete anything.
            </Text>
            <Text style={[styles.label, { color: colors.foreground }]}>Contact email</Text>
            <TextInput
              accessibilityLabel="Contact email"
              testID="deletion-email"
              value={email}
              onChangeText={setEmailOverride}
              placeholder="you@example.com"
              placeholderTextColor={colors.mutedForeground}
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              textContentType="emailAddress"
              maxLength={254}
              style={[styles.input, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.input }]}
            />
            <Text style={[styles.help, { color: colors.mutedForeground }]}>
              Used only to contact you for identity verification. Entering an email does not prove account ownership.
            </Text>

            <Text style={[styles.label, { color: colors.foreground }]}>Optional note</Text>
            <TextInput
              accessibilityLabel="Optional note for the owner"
              testID="deletion-note"
              value={note}
              onChangeText={setNote}
              placeholder="Anything the owner should know"
              placeholderTextColor={colors.mutedForeground}
              multiline
              maxLength={1000}
              textAlignVertical="top"
              style={[styles.input, styles.noteInput, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.input }]}
            />
            <Text style={[styles.help, { color: colors.mutedForeground }]}>
              Do not include passwords, payment information, or photos of identification. {note.length}/1000
            </Text>

            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: confirmed }}
              testID="deletion-confirm"
              onPress={() => setConfirmed((value) => !value)}
              style={styles.checkRow}
            >
              <View style={[styles.checkbox, { borderColor: confirmed ? colors.primary : colors.mutedForeground, backgroundColor: confirmed ? colors.primary : 'transparent' }]}>
                {confirmed ? <Text style={[styles.checkmark, { color: colors.primaryForeground }]}>✓</Text> : null}
              </View>
              <Text style={[styles.body, styles.checkCopy, { color: colors.foreground }]}>
                I am requesting deletion of my Park Collectors account and associated data. I understand nothing is deleted immediately and some records may be retained as required.
              </Text>
            </Pressable>
            {request.isError ? (
              <Text accessibilityRole="alert" style={[styles.error, { color: colors.destructive }]} testID="deletion-error">
                {(request.error as { data?: { error?: string } }).data?.error ?? 'We could not send your request. Please try again.'}
              </Text>
            ) : null}
            <Pressable
              accessibilityRole="button"
              testID="deletion-submit"
              onPress={submit}
              disabled={!canSubmit || request.isPending}
              style={({ pressed }) => [
                styles.primaryButton,
                { backgroundColor: colors.primary, opacity: !canSubmit || request.isPending ? 0.55 : pressed ? 0.82 : 1 },
              ]}
            >
              <Text style={[styles.primaryText, { color: colors.primaryForeground }]}>
                {request.isPending ? 'Sending request…' : 'Send deletion request'}
              </Text>
            </Pressable>
          </>
        )}
      </View>

      {isSignedIn ? (
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.sectionTitle, { color: colors.foreground }]}>Your requests</Text>
          {!isLoaded || requests.isPending ? <LoadingState label="Loading your requests…" />
            : requests.isError ? (
              <View>
                <Text style={[styles.error, { color: colors.destructive }]}>Your request history could not be loaded.</Text>
                <Pressable accessibilityRole="button" onPress={() => void requests.refetch()} testID="deletion-history-retry">
                  <Text style={[styles.link, { color: colors.primary }]}>Try again</Text>
                </Pressable>
              </View>
            )
              : !requests.data?.length ? <Text style={[styles.help, { color: colors.mutedForeground }]}>You have not made a deletion request.</Text>
                : requests.data.map((item) => (
                  <View key={item.id} style={[styles.historyItem, { borderColor: colors.border }]} testID={`deletion-history-${item.id}`}>
                    <Text style={[styles.historyStatus, { color: colors.foreground }]}>{statusLabels[item.status]}</Text>
                    <Text style={[styles.help, { color: colors.mutedForeground }]}>
                      Submitted {new Date(item.createdAt).toLocaleDateString()} · {item.email}
                    </Text>
                    {item.reviewNote ? <Text style={[styles.historyNote, { color: colors.foreground }]}>{item.reviewNote}</Text> : null}
                  </View>
                ))}
          <Text style={[styles.help, { color: colors.mutedForeground }]}>
            You can also submit a request from the public deletion page after uninstalling the app.
          </Text>
        </View>
      ) : null}
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          if (router.canGoBack()) router.back();
          else router.replace('/');
        }}
        testID="deletion-back"
      >
        <Text style={[styles.link, { color: colors.primary }]}>Back to the app</Text>
      </Pressable>
    </AppPage>
  );
}

const styles = StyleSheet.create({
  page: { gap: 15 },
  card: { borderWidth: 1, borderRadius: 20, padding: 18, gap: 12 },
  receipt: { borderWidth: 1, borderRadius: 15, padding: 14, gap: 9 },
  receiptTitle: { fontFamily: 'Georgia', fontSize: 21 },
  sectionTitle: { fontFamily: 'Georgia', fontSize: 18 },
  body: { fontSize: 13, lineHeight: 19 },
  help: { fontSize: 11, lineHeight: 17 },
  label: { fontSize: 12, fontWeight: '700', marginTop: 2 },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 13, paddingHorizontal: 13, fontSize: 14 },
  noteInput: { minHeight: 100, paddingTop: 12 },
  checkRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 5 },
  checkbox: { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  checkmark: { fontSize: 15, fontWeight: '900', lineHeight: 18 },
  checkCopy: { flex: 1 },
  primaryButton: { minHeight: 50, borderRadius: 15, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 },
  primaryText: { fontSize: 14, fontWeight: '800', textAlign: 'center' },
  link: { fontSize: 12, fontWeight: '700', textAlign: 'center', paddingVertical: 5 },
  error: { fontSize: 12, lineHeight: 18 },
  historyItem: { borderTopWidth: 1, paddingTop: 10, gap: 5 },
  historyStatus: { fontSize: 12, fontWeight: '700', lineHeight: 18 },
  historyNote: { fontSize: 12, lineHeight: 18 },
});
