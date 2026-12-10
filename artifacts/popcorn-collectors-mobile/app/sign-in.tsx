import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Link, Redirect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth, useSignIn } from '@clerk/expo';
import { AppPage } from '@/components/AppPage';
import { BrandHeader } from '@/components/BrandHeader';
import { LoadingState } from '@/components/QueryState';
import { useColors } from '@/hooks/useColors';
import { openWebsite } from '@/lib/website';

export default function SignInScreen() {
  const colors = useColors();
  const router = useRouter();
  const { isLoaded, isSignedIn } = useAuth();
  const { signIn, errors, fetchStatus } = useSignIn();
  const [emailAddress, setEmailAddress] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [verificationRequired, setVerificationRequired] = useState(false);
  const [feedback, setFeedback] = useState('');
  const busy = fetchStatus === 'fetching';

  if (!isLoaded) return <LoadingState label="Preparing sign-in…" />;
  if (isSignedIn) return <Redirect href="/(tabs)" />;

  const finishSignIn = async () => {
    await signIn.finalize({
      navigate: ({ session, decorateUrl }) => {
        if (session?.currentTask) {
          setFeedback('Your account needs another verification step. Sign in on the website to finish it.');
          return;
        }
        router.replace(decorateUrl('/(tabs)') as never);
      },
    });
  };

  const submitCredentials = async () => {
    setFeedback('');
    try {
      const result = await signIn.password({ emailAddress: emailAddress.trim(), password });
      if (result.error) {
        setFeedback(result.error.message || 'Those sign-in details were not accepted.');
        return;
      }
      if (signIn.status === 'complete') {
        await finishSignIn();
        return;
      }
      if (signIn.status === 'needs_client_trust') {
        await signIn.mfa.sendEmailCode();
        setVerificationRequired(true);
        return;
      }
      if (signIn.status === 'needs_second_factor') {
        const emailCodeAvailable = signIn.supportedSecondFactors.some((factor) => factor.strategy === 'email_code');
        if (emailCodeAvailable) {
          await signIn.mfa.sendEmailCode();
          setVerificationRequired(true);
        } else {
          setFeedback('This account needs a verification method not yet available in the iPhone app. Use the website to sign in.');
        }
      }
    } catch {
      setFeedback('Sign-in could not be completed. Please check your connection and try again.');
    }
  };

  const verifyCode = async () => {
    setFeedback('');
    try {
      await signIn.mfa.verifyEmailCode({ code: code.trim() });
      if (signIn.status === 'complete') {
        await finishSignIn();
      } else {
        setFeedback('That code did not finish sign-in. Check it and try again.');
      }
    } catch {
      setFeedback('The verification code was not accepted. Check it and try again.');
    }
  };

  return (
    <AppPage contentStyle={styles.page} keyboardAware>
      <BrandHeader title="Welcome back" subtitle="Sign in to your collector account." />
      <View style={[styles.form, { backgroundColor: colors.card, borderColor: colors.border }]}>
        {verificationRequired ? (
          <>
            <Text style={[styles.formTitle, { color: colors.foreground }]}>Check your email</Text>
            <Text style={[styles.help, { color: colors.mutedForeground }]}>
              Enter the verification code sent to {emailAddress.trim()}.
            </Text>
            <TextInput
              accessibilityLabel="Email verification code"
              testID="sign-in-code"
              value={code}
              onChangeText={setCode}
              placeholder="Verification code"
              placeholderTextColor={colors.mutedForeground}
              keyboardType="number-pad"
              autoComplete="one-time-code"
              style={[styles.input, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.input }]}
            />
            {errors.fields.code?.message ? <Text style={styles.error}>{errors.fields.code.message}</Text> : null}
            <Pressable
              accessibilityRole="button"
              testID="verify-sign-in"
              onPress={() => void verifyCode()}
              disabled={busy || !code.trim()}
              style={({ pressed }) => [
                styles.submit,
                { backgroundColor: colors.primary, opacity: busy || !code.trim() ? 0.55 : pressed ? 0.8 : 1 },
              ]}
            >
              {busy ? <ActivityIndicator color={colors.primaryForeground} /> : <Text style={[styles.submitText, { color: colors.primaryForeground }]}>Verify and continue</Text>}
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => void signIn.mfa.sendEmailCode()} disabled={busy}>
              <Text style={[styles.linkText, { color: colors.primary }]}>Send a new code</Text>
            </Pressable>
          </>
        ) : (
          <>
            <Text style={[styles.formTitle, { color: colors.foreground }]}>Sign in</Text>
            <Text style={[styles.label, { color: colors.foreground }]}>Email address</Text>
            <TextInput
              accessibilityLabel="Email address"
              testID="sign-in-email"
              value={emailAddress}
              onChangeText={setEmailAddress}
              placeholder="you@example.com"
              placeholderTextColor={colors.mutedForeground}
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              textContentType="emailAddress"
              style={[styles.input, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.input }]}
            />
            {errors.fields.identifier?.message ? <Text style={styles.error}>{errors.fields.identifier.message}</Text> : null}
            <Text style={[styles.label, { color: colors.foreground }]}>Password</Text>
            <TextInput
              accessibilityLabel="Password"
              testID="sign-in-password"
              value={password}
              onChangeText={setPassword}
              placeholder="Password"
              placeholderTextColor={colors.mutedForeground}
              secureTextEntry
              autoComplete="password"
              textContentType="password"
              style={[styles.input, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.input }]}
            />
            {errors.fields.password?.message ? <Text style={styles.error}>{errors.fields.password.message}</Text> : null}
            <Pressable
              accessibilityRole="button"
              testID="submit-sign-in"
              onPress={() => void submitCredentials()}
              disabled={busy || !emailAddress.trim() || !password}
              style={({ pressed }) => [
                styles.submit,
                { backgroundColor: colors.primary, opacity: busy || !emailAddress.trim() || !password ? 0.55 : pressed ? 0.8 : 1 },
              ]}
            >
              {busy ? <ActivityIndicator color={colors.primaryForeground} /> : <Text style={[styles.submitText, { color: colors.primaryForeground }]}>Continue</Text>}
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => void openWebsite('/sign-in/forgot-password')}>
              <Text style={[styles.linkText, { color: colors.primary }]}>Forgot password?</Text>
            </Pressable>
          </>
        )}
        {feedback ? <Text accessibilityRole="alert" style={styles.error}>{feedback}</Text> : null}
      </View>
      <Link href="/" asChild>
        <Pressable accessibilityRole="button" style={styles.backLink} testID="sign-in-back">
          <Ionicons name="arrow-back" size={17} color={colors.primary} />
          <Text style={[styles.linkText, { color: colors.primary }]}>Back</Text>
        </Pressable>
      </Link>
      <Pressable accessibilityRole="button" onPress={() => router.push('/sign-up')} testID="sign-in-create-account">
        <Text style={[styles.linkText, { color: colors.primary }]}>Create an account</Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={() => router.push('/account-deletion')} testID="sign-in-account-deletion">
        <Text style={[styles.note, { color: colors.mutedForeground }]}>Request account deletion</Text>
      </Pressable>
    </AppPage>
  );
}

const styles = StyleSheet.create({
  page: { justifyContent: 'center', gap: 15 },
  form: { borderWidth: 1, borderRadius: 20, padding: 18, gap: 11 },
  formTitle: { fontFamily: 'Georgia', fontSize: 22, marginBottom: 2 },
  label: { fontSize: 12, fontWeight: '700', marginTop: 2 },
  help: { fontSize: 12, lineHeight: 18 },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 13, paddingHorizontal: 13, fontSize: 14 },
  submit: { minHeight: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  submitText: { fontSize: 14, fontWeight: '800' },
  error: { color: '#ff9b9b', fontSize: 12, lineHeight: 17 },
  linkText: { fontSize: 12, fontWeight: '700', textAlign: 'center', paddingVertical: 5 },
  backLink: { alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6 },
  note: { textAlign: 'center', fontSize: 11, lineHeight: 16, paddingHorizontal: 12 },
});
