import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Redirect, useRouter } from 'expo-router';
import { useAuth, useSignUp } from '@clerk/expo';
import { AppPage } from '@/components/AppPage';
import { BrandHeader } from '@/components/BrandHeader';
import { LoadingState } from '@/components/QueryState';
import { useColors } from '@/hooks/useColors';

export default function SignUpScreen() {
  const colors = useColors();
  const router = useRouter();
  const { isLoaded, isSignedIn } = useAuth();
  const { signUp, errors, fetchStatus } = useSignUp();
  const [emailAddress, setEmailAddress] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [verificationRequested, setVerificationRequested] = useState(false);
  const [feedback, setFeedback] = useState('');
  const busy = fetchStatus === 'fetching';
  const awaitingEmailCode =
    verificationRequested ||
    (signUp.status === 'missing_requirements' &&
      signUp.unverifiedFields.includes('email_address') &&
      signUp.missingFields.length === 0);

  if (!isLoaded) return <LoadingState label="Preparing account creation…" />;
  if (isSignedIn || signUp.status === 'complete') return <Redirect href="/profile-setup" />;

  const createAccount = async () => {
    if (busy || !emailAddress.trim() || !password) return;
    setFeedback('');
    try {
      const result = await signUp.password({
        emailAddress: emailAddress.trim(),
        password,
      });
      if (result.error) {
        setFeedback(result.error.message || 'We could not create your account. Check your details and try again.');
        return;
      }
      await signUp.verifications.sendEmailCode();
      setVerificationRequested(true);
    } catch {
      setFeedback('We could not send a verification code. Check your connection and try again.');
    }
  };

  const finishAccount = async () => {
    setFeedback('');
    try {
      await signUp.verifications.verifyEmailCode({ code: code.trim() });
      if (signUp.status !== 'complete') {
        setFeedback('That code did not finish account creation. Check it and try again.');
        return;
      }
      await signUp.finalize({
        navigate: ({ session, decorateUrl }) => {
          if (session?.currentTask) {
            setFeedback('Your account needs another verification step. Sign in on the website to finish it.');
            return;
          }
          router.replace(decorateUrl('/profile-setup') as never);
        },
      });
    } catch {
      setFeedback('That verification code was not accepted. Check it and try again.');
    }
  };

  return (
    <AppPage contentStyle={styles.page} keyboardAware>
      <BrandHeader
        title={awaitingEmailCode ? 'Verify your email' : 'Create your account'}
        subtitle={awaitingEmailCode ? 'Enter the code we sent before setting up your profile.' : 'A free account keeps your collection connected.'}
      />
      <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        {awaitingEmailCode ? (
          <>
            <Text style={[styles.title, { color: colors.foreground }]}>Check your inbox</Text>
            <Text style={[styles.help, { color: colors.mutedForeground }]}>
              Enter the email code sent to {emailAddress.trim()}.
            </Text>
            <Text style={[styles.label, { color: colors.foreground }]}>Verification code</Text>
            <TextInput
              accessibilityLabel="Email verification code"
              testID="sign-up-code"
              value={code}
              onChangeText={setCode}
              placeholder="Enter code"
              placeholderTextColor={colors.mutedForeground}
              keyboardType="number-pad"
              autoComplete="one-time-code"
              textContentType="oneTimeCode"
              returnKeyType="go"
              onSubmitEditing={() => void finishAccount()}
              maxLength={12}
              style={[styles.input, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.input }]}
            />
            {errors.fields.code?.message ? <Text style={[styles.error, { color: colors.destructive }]}>{errors.fields.code.message}</Text> : null}
            <Pressable
              accessibilityRole="button"
              testID="verify-sign-up"
              onPress={() => void finishAccount()}
              disabled={busy || !code.trim()}
              style={({ pressed }) => [
                styles.primaryButton,
                { backgroundColor: colors.primary, opacity: busy || !code.trim() ? 0.55 : pressed ? 0.82 : 1 },
              ]}
            >
              {busy ? <ActivityIndicator color={colors.primaryForeground} /> : <Text style={[styles.primaryText, { color: colors.primaryForeground }]}>Verify and continue</Text>}
            </Pressable>
            <Pressable
              accessibilityRole="button"
              testID="resend-sign-up-code"
              onPress={() => {
                setFeedback('');
                void signUp.verifications.sendEmailCode().catch(() => setFeedback('We could not send another code. Please try again.'));
              }}
              disabled={busy}
            >
              <Text style={[styles.link, { color: colors.primary }]}>Send a new code</Text>
            </Pressable>
          </>
        ) : (
          <>
            <Text style={[styles.title, { color: colors.foreground }]}>Start with your email</Text>
            <Text style={[styles.label, { color: colors.foreground }]}>Email address</Text>
            <TextInput
              accessibilityLabel="Email address"
              testID="sign-up-email"
              value={emailAddress}
              onChangeText={setEmailAddress}
              placeholder="you@example.com"
              placeholderTextColor={colors.mutedForeground}
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              textContentType="emailAddress"
              maxLength={254}
              style={[styles.input, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.input }]}
            />
            {errors.fields.emailAddress?.message ? <Text style={[styles.error, { color: colors.destructive }]}>{errors.fields.emailAddress.message}</Text> : null}
            <Text style={[styles.label, { color: colors.foreground }]}>Password</Text>
            <TextInput
              accessibilityLabel="Password"
              testID="sign-up-password"
              value={password}
              onChangeText={setPassword}
              placeholder="Create a password"
              placeholderTextColor={colors.mutedForeground}
              secureTextEntry
              autoCapitalize="none"
              autoComplete="new-password"
              textContentType="newPassword"
              returnKeyType="go"
              onSubmitEditing={() => void createAccount()}
              style={[styles.input, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.input }]}
            />
            {errors.fields.password?.message ? <Text style={[styles.error, { color: colors.destructive }]}>{errors.fields.password.message}</Text> : null}
            <Pressable
              accessibilityRole="button"
              testID="submit-sign-up"
              onPress={() => void createAccount()}
              disabled={busy || !emailAddress.trim() || !password}
              style={({ pressed }) => [
                styles.primaryButton,
                { backgroundColor: colors.primary, opacity: busy || !emailAddress.trim() || !password ? 0.55 : pressed ? 0.82 : 1 },
              ]}
            >
              {busy ? <ActivityIndicator color={colors.primaryForeground} /> : <Text style={[styles.primaryText, { color: colors.primaryForeground }]}>Continue with email</Text>}
            </Pressable>
            <Text style={[styles.help, { color: colors.mutedForeground }]}>
              We’ll verify your email before asking for your collector profile and agreements.
            </Text>
          </>
        )}
        {feedback ? <Text accessibilityRole="alert" style={[styles.error, { color: colors.destructive }]}>{feedback}</Text> : null}
      </View>

      <View nativeID="clerk-captcha" />
      <Pressable accessibilityRole="button" onPress={() => router.push('/sign-in')} testID="sign-up-sign-in">
        <Text style={[styles.link, { color: colors.primary }]}>Already have an account? Sign in</Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={() => router.push('/account-deletion')} testID="sign-up-account-deletion">
        <Text style={[styles.smallLink, { color: colors.mutedForeground }]}>Request account deletion</Text>
      </Pressable>
    </AppPage>
  );
}

const styles = StyleSheet.create({
  page: { justifyContent: 'center', gap: 15 },
  card: { borderWidth: 1, borderRadius: 20, padding: 18, gap: 11 },
  title: { fontFamily: 'Georgia', fontSize: 22, marginBottom: 2 },
  label: { fontSize: 12, fontWeight: '700', marginTop: 2 },
  help: { fontSize: 12, lineHeight: 18 },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 13, paddingHorizontal: 13, fontSize: 14 },
  primaryButton: { minHeight: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  primaryText: { fontSize: 14, fontWeight: '800' },
  error: { fontSize: 12, lineHeight: 17 },
  link: { fontSize: 12, fontWeight: '700', textAlign: 'center', paddingVertical: 5 },
  smallLink: { fontSize: 11, textAlign: 'center', textDecorationLine: 'underline', paddingVertical: 4 },
});
