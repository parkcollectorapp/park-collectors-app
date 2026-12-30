import React, { useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@clerk/expo';
import { useQueryClient } from '@tanstack/react-query';
import * as WebBrowser from 'expo-web-browser';
import {
  getGetListingsQueryKey,
  getGetMarketplaceOrdersQueryKey,
  useCheckoutListing,
  useGetListings,
  useQuoteListingShipping,
  type MarketplaceDeliveryAddress,
  type MarketplaceShippingQuote,
} from '@workspace/api-client-react';
import { AppPage } from '@/components/AppPage';
import { BrandHeader } from '@/components/BrandHeader';
import { ErrorState, LoadingState } from '@/components/QueryState';
import { useColors } from '@/hooks/useColors';
import { errorMessage, formatCents, formatMoney, listingTitle, paymentRequestOptions } from '@/lib/marketplace';

type AddressField = keyof MarketplaceDeliveryAddress;

const ADDRESS_FIELDS: { key: AddressField; label: string; autoCapitalize?: 'words' | 'characters' | 'none' }[] = [
  { key: 'name', label: 'Full name', autoCapitalize: 'words' },
  { key: 'line1', label: 'Street address', autoCapitalize: 'words' },
  { key: 'line2', label: 'Apartment, suite (optional)' },
  { key: 'city', label: 'City', autoCapitalize: 'words' },
  { key: 'state', label: 'State / region', autoCapitalize: 'characters' },
  { key: 'postalCode', label: 'Postal code', autoCapitalize: 'characters' },
  { key: 'country', label: 'Country code (e.g. US, CA)', autoCapitalize: 'characters' },
];

export default function ListingCheckoutScreen() {
  const colors = useColors();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { isLoaded, isSignedIn } = useAuth();
  const { id } = useLocalSearchParams<{ id: string }>();

  const listings = useGetListings({
    query: { queryKey: getGetListingsQueryKey(), enabled: isLoaded && Boolean(isSignedIn), staleTime: 30_000 },
  });
  const listing = useMemo(
    () => (listings.data ?? []).find((item) => item.id === id),
    [listings.data, id],
  );

  const [address, setAddress] = useState<MarketplaceDeliveryAddress>({
    name: '',
    line1: '',
    line2: '',
    city: '',
    state: '',
    postalCode: '',
    country: 'US',
  });
  const [quantity, setQuantity] = useState(1);
  const [quote, setQuote] = useState<MarketplaceShippingQuote | null>(null);
  const [paymentOpened, setPaymentOpened] = useState(false);

  const requestOptions = paymentRequestOptions();

  const quoteMutation = useQuoteListingShipping({
    request: requestOptions,
    mutation: {
      onSuccess: (result) => setQuote(result),
      onError: (error) => {
        setQuote(null);
        Alert.alert('Shipping quote unavailable', errorMessage(error));
      },
    },
  });

  const checkoutMutation = useCheckoutListing({
    request: requestOptions,
    mutation: {
      onSuccess: async (result) => {
        // The API returns a hosted Stripe Checkout URL (the same one the web
        // app navigates to). Open it in the in-app browser; the order is
        // reconciled server-side by Stripe webhooks once payment completes.
        await WebBrowser.openBrowserAsync(result.url);
        setPaymentOpened(true);
        void queryClient.invalidateQueries({ queryKey: getGetMarketplaceOrdersQueryKey() });
        void queryClient.invalidateQueries({ queryKey: getGetListingsQueryKey() });
      },
      onError: (error) => Alert.alert('Checkout unavailable', errorMessage(error)),
    },
  });

  if (!isLoaded) return <LoadingState label="Preparing your collector app…" />;
  if (!isSignedIn) return <Redirect href="/sign-in" />;

  const maxQuantity = Math.max(1, listing?.quantityAvailable ?? 1);
  const addressComplete = Boolean(
    address.name.trim() && address.line1.trim() && address.city.trim()
    && address.state.trim() && address.postalCode.trim() && /^[A-Z]{2}$/.test(address.country.trim()),
  );

  const updateAddress = (key: AddressField, value: string) => {
    setAddress((current) => ({ ...current, [key]: key === 'country' ? value.toUpperCase() : value }));
    setQuote(null);
  };

  const requestQuote = () => {
    if (!listing || !addressComplete) return;
    quoteMutation.mutate({
      id: listing.id,
      data: {
        postalCode: address.postalCode.trim(),
        country: address.country.trim(),
        quantities: { [listing.id]: quantity },
      },
    });
  };

  const pay = () => {
    if (!listing || !quote) return;
    checkoutMutation.mutate({
      id: listing.id,
      data: {
        quoteToken: quote.quoteToken,
        address: { ...address, line2: address.line2?.trim() ? address.line2 : undefined },
        quantities: { [listing.id]: quantity },
      },
    });
  };

  return (
    <AppPage keyboardAware contentStyle={styles.pageContent}>
      <BrandHeader title="Checkout" subtitle="Shipping is quoted before you pay." />
      <Pressable
        accessibilityRole="button"
        testID="checkout-back"
        onPress={() => router.back()}
        style={({ pressed }) => [styles.back, { borderColor: colors.border, opacity: pressed ? 0.7 : 1 }]}
      >
        <Ionicons name="arrow-back" size={18} color={colors.primary} />
        <Text style={{ color: colors.foreground, fontWeight: '700' }}>Back to listing</Text>
      </Pressable>
      {listings.isPending ? (
        <LoadingState label="Loading the listing…" />
      ) : listings.isError ? (
        <ErrorState onRetry={() => void listings.refetch()} />
      ) : !listing ? (
        <View style={[styles.info, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.body, { color: colors.foreground }]}>This listing is no longer available.</Text>
        </View>
      ) : paymentOpened ? (
        <View style={[styles.info, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.infoTitle, { color: colors.foreground }]}>Payment window closed</Text>
          <Text style={[styles.body, { color: colors.mutedForeground }]}>
            If you completed payment, your order will appear in My orders once Stripe confirms it
            (usually within a minute). If you canceled, the listing hold expires on its own — you
            can also cancel it right away from My orders.
          </Text>
          <Pressable
            accessibilityRole="button"
            testID="checkout-view-orders"
            onPress={() => router.replace('/orders')}
            style={({ pressed }) => [styles.primaryButton, { backgroundColor: colors.primary, opacity: pressed ? 0.82 : 1 }]}
          >
            <Text style={[styles.primaryButtonText, { color: colors.primaryForeground }]}>View My orders</Text>
          </Pressable>
        </View>
      ) : (
        <>
          <View style={[styles.info, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.body, { color: colors.foreground }]}>{listingTitle(listing)}</Text>
            <Text style={[styles.body, { color: colors.mutedForeground }]}>
              {formatMoney(listing.price)} each · {listing.condition} · Seller {listing.memberName}
            </Text>
            {maxQuantity > 1 ? (
              <View style={styles.quantityRow}>
                <Text style={[styles.body, { color: colors.foreground }]}>Quantity</Text>
                <View style={styles.stepper}>
                  <Pressable
                    accessibilityRole="button"
                    testID="checkout-qty-minus"
                    disabled={quantity <= 1}
                    onPress={() => { setQuantity((q) => Math.max(1, q - 1)); setQuote(null); }}
                    style={[styles.stepButton, { borderColor: colors.border, opacity: quantity <= 1 ? 0.4 : 1 }]}
                  >
                    <Ionicons name="remove" size={16} color={colors.foreground} />
                  </Pressable>
                  <Text style={[styles.quantityValue, { color: colors.foreground }]}>{quantity}</Text>
                  <Pressable
                    accessibilityRole="button"
                    testID="checkout-qty-plus"
                    disabled={quantity >= maxQuantity}
                    onPress={() => { setQuantity((q) => Math.min(maxQuantity, q + 1)); setQuote(null); }}
                    style={[styles.stepButton, { borderColor: colors.border, opacity: quantity >= maxQuantity ? 0.4 : 1 }]}
                  >
                    <Ionicons name="add" size={16} color={colors.foreground} />
                  </Pressable>
                </View>
              </View>
            ) : null}
          </View>

          <Text style={[styles.sectionTitle, { color: colors.foreground }]}>Delivery address</Text>
          {ADDRESS_FIELDS.map((field) => (
            <View key={field.key} style={styles.field}>
              <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>{field.label}</Text>
              <TextInput
                accessibilityLabel={field.label}
                testID={`checkout-address-${field.key}`}
                value={address[field.key] ?? ''}
                onChangeText={(value) => updateAddress(field.key, value)}
                autoCapitalize={field.autoCapitalize ?? 'sentences'}
                autoCorrect={false}
                style={[styles.input, { backgroundColor: colors.input, borderColor: colors.border, color: colors.foreground }]}
              />
            </View>
          ))}

          {quote ? (
            <View style={[styles.info, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Text style={[styles.label, { color: colors.primary }]}>SHIPPING QUOTE</Text>
              <Text style={[styles.body, { color: colors.foreground }]}>{quote.label}</Text>
              <Text style={[styles.body, { color: colors.mutedForeground }]}>
                Item {formatCents(quote.itemCents)} · Shipping {formatCents(quote.shippingCents)}
              </Text>
              <Text style={[styles.total, { color: colors.foreground }]}>Total {formatCents(quote.grossCents)}</Text>
              <Text style={[styles.body, { color: colors.mutedForeground }]}>
                Quote valid until {new Date(quote.expiresAt).toLocaleTimeString()}. Payment is
                collected on Stripe’s secure page and held until delivery is confirmed.
              </Text>
            </View>
          ) : null}

          {!quote ? (
            <Pressable
              accessibilityRole="button"
              testID="checkout-get-quote"
              disabled={!addressComplete || quoteMutation.isPending}
              onPress={requestQuote}
              style={({ pressed }) => [
                styles.primaryButton,
                { backgroundColor: colors.primary, opacity: !addressComplete || quoteMutation.isPending ? 0.45 : pressed ? 0.82 : 1 },
              ]}
            >
              <Text style={[styles.primaryButtonText, { color: colors.primaryForeground }]}>
                {quoteMutation.isPending ? 'Getting quote…' : 'Get shipping quote'}
              </Text>
            </Pressable>
          ) : (
            <Pressable
              accessibilityRole="button"
              testID="checkout-pay"
              disabled={checkoutMutation.isPending}
              onPress={pay}
              style={({ pressed }) => [
                styles.primaryButton,
                { backgroundColor: colors.primary, opacity: checkoutMutation.isPending ? 0.45 : pressed ? 0.82 : 1 },
              ]}
            >
              <Text style={[styles.primaryButtonText, { color: colors.primaryForeground }]}>
                {checkoutMutation.isPending ? 'Opening secure payment…' : `Continue to payment · ${formatCents(quote.grossCents)}`}
              </Text>
            </Pressable>
          )}
        </>
      )}
    </AppPage>
  );
}

const styles = StyleSheet.create({
  pageContent: { gap: 14 },
  back: { minHeight: 42, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, borderWidth: 1, borderRadius: 13 },
  info: { padding: 15, gap: 6, borderWidth: 1, borderRadius: 16 },
  infoTitle: { fontSize: 15, fontWeight: '700' },
  label: { fontSize: 9, letterSpacing: 1.25, fontWeight: '800' },
  body: { fontSize: 13, lineHeight: 20 },
  total: { fontSize: 16, fontWeight: '800' },
  sectionTitle: { fontFamily: 'Georgia', fontSize: 18, marginTop: 4 },
  field: { gap: 6 },
  fieldLabel: { fontSize: 11, fontWeight: '700' },
  input: { height: 46, borderWidth: 1, borderRadius: 13, paddingHorizontal: 12, fontSize: 14 },
  quantityRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  stepButton: { width: 34, height: 34, borderWidth: 1, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  quantityValue: { fontSize: 15, fontWeight: '800', minWidth: 20, textAlign: 'center' },
  primaryButton: { minHeight: 52, borderRadius: 15, alignItems: 'center', justifyContent: 'center', marginTop: 4, paddingHorizontal: 14 },
  primaryButtonText: { fontSize: 15, fontWeight: '800', textAlign: 'center' },
});
