import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Link, Redirect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import { useAuth, useSignIn } from '@clerk/expo';
import { useSSO } from '@clerk/expo/experimental';
import { AppPage } from '@/components/AppPage';
import { BrandHeader } from '@/components/BrandHeader';
import { LoadingState } from '@/components/QueryState';
import { useColors } from '@/hooks/useColors';
import { openWebsite } from '@/lib/website';

// Completes any pending browser auth session when the app resumes (Clerk Expo SSO pattern).
WebBrowser.maybeCompleteAuthSession();

// Pre-loads the browser on Android so SSO sign-in opens faster (Clerk Expo docs pattern).
function useWarmUpBrowser() {
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    void WebBrowser.warmUpAsync();
    return () => {
      void WebBrowser.coolDownAsync();
    };
  }, []);
}

type OAuthStrategy = 'oauth_google' | 'oauth_apple';
type CodePurpose = 'mfa' | 'email_code';

// Clerk returns this when a password is attempted on an account that has no
// password (e.g. it was created with Google or with email-code sign-in).
function isStrategyForUserInvalid(error: { code?: string; message?: string } | null | undefined) {
  if (!error) return false;
  return error.code === 'strategy_for_user_invalid' || /verification strategy is not valid/i.test(error.message ?? '');
}

export default function SignInScreen() {
  const colors = useColors();
  const router = useRouter();
  const { isLoaded, isSignedIn } = useAuth();
  const { signIn, errors, fetchStatus } = useSignIn();
  const { startSSOFlow } = useSSO();
  useWarmUpBrowser();
  const [emailAddress, setEmailAddress] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [verificationRequired, setVerificationRequired] = useState(false);
  const [codePurpose, setCodePurpose] = useState<CodePurpose>('mfa');
  const [suggestEmailCode, setSuggestEmailCode] = useState(false);
  const [ssoStrategy, setSsoStrategy] = useState<OAuthStrategy | null>(null);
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

  // Shared handling for a verified first factor (password or email code):
  // finish when complete, otherwise fall into the email-code MFA step.
  const continueSignIn = async () => {
    if (signIn.status === 'complete') {
      await finishSignIn();
      return;
    }
    if (signIn.status === 'needs_client_trust') {
      await signIn.mfa.sendEmailCode();
      setCode('');
      setCodePurpose('mfa');
      setVerificationRequired(true);
      return;
    }
    if (signIn.status === 'needs_second_factor') {
      const emailCodeAvailable = signIn.supportedSecondFactors.some((factor) => factor.strategy === 'email_code');
      if (emailCodeAvailable) {
        await signIn.mfa.sendEmailCode();
        setCode('');
        setCodePurpose('mfa');
        setVerificationRequired(true);
      } else {
        setFeedback('This account needs a verification method not yet available in the iPhone app. Use the website to sign in.');
      }
    }
  };

  const submitCredentials = async () => {
    setFeedback('');
    setSuggestEmailCode(false);
    try {
      const result = await signIn.password({ emailAddress: emailAddress.trim(), password });
      if (result.error) {
        if (isStrategyForUserInvalid(result.error)) {
          // This account has no password (Google / email-code account). Point
          // the user at the email-code option instead of a dead end.
          setSuggestEmailCode(true);
          setFeedback(
            "This account doesn't use a password — it was created with Google or an email sign-in code. Use one of those options below.",
          );
        } else {
          setFeedback(result.error.message || 'Those sign-in details were not accepted.');
        }
        return;
      }
      await continueSignIn();
    } catch {
      setFeedback('Sign-in could not be completed. Please check your connection and try again.');
    }
  };

  const submitEmailCode = async () => {
    const identifier = emailAddress.trim();
    if (!identifier) return;
    setFeedback('');
    setSuggestEmailCode(false);
    try {
      const createResult = await signIn.create({ identifier });
      if (createResult.error) {
        setFeedback(createResult.error.message || 'We could not start sign-in for that email address.');
        return;
      }
      const sendResult = await signIn.emailCode.sendCode({ emailAddress: identifier });
      if (sendResult.error) {
        setFeedback(sendResult.error.message || 'We could not email a sign-in code. Please try again.');
        return;
      }
      setCode('');
      setCodePurpose('email_code');
      setVerificationRequired(true);
    } catch {
      setFeedback('Sign-in could not be completed. Please check your connection and try again.');
    }
  };

  const startOAuth = async (strategy: OAuthStrategy) => {
    setFeedback('');
    setSuggestEmailCode(false);
    setSsoStrategy(strategy);
    try {
      const { createdSessionId, authSessionResult, signIn: ssoSignIn, signUp: ssoSignUp } = await startSSOFlow({ strategy });
      if (createdSessionId) {
        // The session is active; the signed-in Redirect above takes over.
        return;
      }
      if (authSessionResult?.type === 'cancel' || authSessionResult?.type === 'dismiss') {
        // The user backed out of the browser sign-in; nothing to report.
        return;
      }
      if (ssoSignIn && (ssoSignIn.status === 'needs_client_trust' || ssoSignIn.status === 'needs_second_factor')) {
        const emailCodeAvailable = ssoSignIn.supportedSecondFactors.some((factor) => factor.strategy === 'email_code');
        if (emailCodeAvailable) {
          await ssoSignIn.mfa.sendEmailCode();
          setCode('');
          setCodePurpose('mfa');
          setVerificationRequired(true);
          return;
        }
      }
      if (ssoSignUp || ssoSignIn) {
        setFeedback('That sign-in needs another step that is not in the app yet. Please finish signing in on the website.');
        return;
      }
      setFeedback('Sign-in did not complete. Please try again, or use one of the other options.');
    } catch {
      setFeedback(
        strategy === 'oauth_apple'
          ? 'Apple sign-in is not switched on for this app yet. Please use Google or an email sign-in code instead.'
          : 'That sign-in could not be completed. Please try again, or use one of the other options.',
      );
    } finally {
      setSsoStrategy(null);
    }
  };

  const verifyCode = async () => {
    setFeedback('');
    try {
      if (codePurpose === 'email_code') {
        const result = await signIn.emailCode.verifyCode({ code: code.trim() });
        if (result.error) {
          setFeedback(result.error.message || 'The verification code was not accepted. Check it and try again.');
          return;
        }
        if (signIn.status === 'complete') {
          await finishSignIn();
        } else {
          await continueSignIn();
        }
        return;
      }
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

  const resendCode = async () => {
    setFeedback('');
    try {
      if (codePurpose === 'email_code') {
        const result = await signIn.emailCode.sendCode();
        if (result.error) {
          setFeedback('We could not send another code. Please try again.');
        }
      } else {
        await signIn.mfa.sendEmailCode();
      }
    } catch {
      setFeedback('We could not send another code. Please try again.');
    }
  };

  const backToSignInMethods = async () => {
    setVerificationRequired(false);
    setCode('');
    setCodePurpose('mfa');
    setFeedback('');
    await signIn.reset();
  };

  const codeRecipient = emailAddress.trim();

  return (
    <AppPage contentStyle={styles.page} keyboardAware>
      <BrandHeader title="Welcome back" subtitle="Sign in to your collector account." />
      <View style={[styles.form, { backgroundColor: colors.card, borderColor: colors.border }]}>
        {verificationRequired ? (
          <>
            <Text style={[styles.formTitle, { color: colors.foreground }]}>Check your email</Text>
            <Text style={[styles.help, { color: colors.mutedForeground }]}>
              {codeRecipient
                ? `Enter the verification code sent to ${codeRecipient}.`
                : 'Enter the verification code we just emailed you.'}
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
            <Pressable accessibilityRole="button" onPress={() => void resendCode()} disabled={busy}>
              <Text style={[styles.linkText, { color: colors.primary }]}>Send a new code</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => void backToSignInMethods()} disabled={busy}>
              <Text style={[styles.linkText, { color: colors.primary }]}>Use a different sign-in method</Text>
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
            {suggestEmailCode ? (
              <Pressable
                accessibilityRole="button"
                testID="sign-in-email-code-suggested"
                onPress={() => void submitEmailCode()}
                disabled={busy || !emailAddress.trim()}
                style={({ pressed }) => [
                  styles.submit,
                  { backgroundColor: colors.primary, opacity: busy || !emailAddress.trim() ? 0.55 : pressed ? 0.8 : 1 },
                ]}
              >
                {busy ? <ActivityIndicator color={colors.primaryForeground} /> : <Text style={[styles.submitText, { color: colors.primaryForeground }]}>Email me a sign-in code</Text>}
              </Pressable>
            ) : (
              <Pressable
                accessibilityRole="button"
                testID="sign-in-email-code"
                onPress={() => void submitEmailCode()}
                disabled={busy || !emailAddress.trim()}
              >
                <Text style={[styles.linkText, { color: colors.primary }]}>Email me a sign-in code instead</Text>
              </Pressable>
            )}
            <Pressable accessibilityRole="button" onPress={() => void openWebsite('/sign-in/forgot-password')}>
              <Text style={[styles.linkText, { color: colors.primary }]}>Forgot password?</Text>
            </Pressable>
            <View style={styles.dividerRow}>
              <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
              <Text style={[styles.dividerText, { color: colors.mutedForeground }]}>or</Text>
              <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
            </View>
            <Pressable
              accessibilityRole="button"
              testID="sign-in-google"
              onPress={() => void startOAuth('oauth_google')}
              disabled={busy || ssoStrategy !== null}
              style={({ pressed }) => [
                styles.ssoButton,
                { borderColor: colors.border, backgroundColor: colors.input, opacity: ssoStrategy !== null && ssoStrategy !== 'oauth_google' ? 0.55 : pressed ? 0.8 : 1 },
              ]}
            >
              {ssoStrategy === 'oauth_google' ? (
                <ActivityIndicator color={colors.foreground} />
              ) : (
                <>
                  <Ionicons name="logo-google" size={17} color={colors.foreground} />
                  <Text style={[styles.ssoButtonText, { color: colors.foreground }]}>Continue with Google</Text>
                </>
              )}
            </Pressable>
            <Pressable
              accessibilityRole="button"
              testID="sign-in-apple"
              onPress={() => void startOAuth('oauth_apple')}
              disabled={busy || ssoStrategy !== null}
              style={({ pressed }) => [
                styles.ssoButton,
                { borderColor: colors.border, backgroundColor: colors.input, opacity: ssoStrategy !== null && ssoStrategy !== 'oauth_apple' ? 0.55 : pressed ? 0.8 : 1 },
              ]}
            >
              {ssoStrategy === 'oauth_apple' ? (
                <ActivityIndicator color={colors.foreground} />
              ) : (
                <>
                  <Ionicons name="logo-apple" size={17} color={colors.foreground} />
                  <Text style={[styles.ssoButtonText, { color: colors.foreground }]}>Sign in with Apple</Text>
                </>
              )}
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
  ssoButton: { minHeight: 48, borderRadius: 14, borderWidth: 1, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 },
  ssoButtonText: { fontSize: 14, fontWeight: '700' },
  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 2 },
  dividerLine: { flex: 1, height: 1 },
  dividerText: { fontSize: 11, fontWeight: '700' },
  error: { color: '#ff9b9b', fontSize: 12, lineHeight: 17 },
  linkText: { fontSize: 12, fontWeight: '700', textAlign: 'center', paddingVertical: 5 },
  backLink: { alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6 },
  note: { textAlign: 'center', fontSize: 11, lineHeight: 16, paddingHorizontal: 12 },
});
