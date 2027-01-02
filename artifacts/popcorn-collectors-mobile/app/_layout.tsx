import React, { useEffect } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { setAuthTokenGetter, setBaseUrl } from '@workspace/api-client-react';
import { ClerkProvider, useAuth } from '@clerk/expo';
import { tokenCache } from '@clerk/expo/token-cache';

const apiDomain = process.env.EXPO_PUBLIC_DOMAIN;
if (apiDomain) {
  setBaseUrl(`https://${apiDomain}`);
}

const clerkPublishableKey = process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY || '';
if (!clerkPublishableKey) {
  throw new Error('Missing EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY.');
}

const clerkProxyUrl = process.env.EXPO_PUBLIC_CLERK_PROXY_URL || '';

const queryClient = new QueryClient();

function ApiAuthBridge({ children }: { children: React.ReactNode }) {
  const { getToken } = useAuth();
  setAuthTokenGetter(() => getToken());
  useEffect(() => {
    return () => setAuthTokenGetter(null);
  }, []);
  return <>{children}</>;
}

function RootLayoutNav() {
  return (
    <Stack screenOptions={{ headerBackTitle: 'Back', contentStyle: { backgroundColor: '#0c0d22' } }}>
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="sign-in" options={{ headerShown: false }} />
      <Stack.Screen name="sign-up" options={{ headerShown: false }} />
      <Stack.Screen name="profile-setup" options={{ headerShown: false }} />
      <Stack.Screen name="terms-review" options={{ headerShown: false }} />
      <Stack.Screen name="account-deletion" options={{ headerShown: false }} />
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="bucket/[id]" options={{ headerShown: false, animation: 'slide_from_right' }} />
      <Stack.Screen name="reference/[category]/[itemId]" options={{ headerShown: false, animation: 'slide_from_right' }} />
      <Stack.Screen name="listing/[id]" options={{ headerShown: false, animation: 'slide_from_right' }} />
      <Stack.Screen name="listing/checkout/[id]" options={{ headerShown: false, animation: 'slide_from_right' }} />
      <Stack.Screen name="orders" options={{ headerShown: false, animation: 'slide_from_right' }} />
      <Stack.Screen name="my-listings" options={{ headerShown: false, animation: 'slide_from_right' }} />
      <Stack.Screen name="offers" options={{ headerShown: false, animation: 'slide_from_right' }} />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ClerkProvider
        publishableKey={clerkPublishableKey}
        tokenCache={tokenCache}
        proxyUrl={clerkProxyUrl}
      >
        <ErrorBoundary>
          <QueryClientProvider client={queryClient}>
            <GestureHandlerRootView>
              <KeyboardProvider>
                <ApiAuthBridge>
                  <StatusBar style="light" />
                  <RootLayoutNav />
                </ApiAuthBridge>
              </KeyboardProvider>
            </GestureHandlerRootView>
          </QueryClientProvider>
        </ErrorBoundary>
      </ClerkProvider>
    </SafeAreaProvider>
  );
}
