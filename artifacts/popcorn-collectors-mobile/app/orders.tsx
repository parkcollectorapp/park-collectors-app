import React, { useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Redirect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth, useUser } from '@clerk/expo';
import { useQueryClient } from '@tanstack/react-query';
import {
  getGetListingsQueryKey,
  getGetMarketplaceOrdersQueryKey,
  getGetMyProfileQueryKey,
  useActOnMarketplaceOrder,
  useGetMarketplaceOrders,
  useGetMyProfile,
  type MarketplaceOrder,
} from '@workspace/api-client-react';
import { AppPage } from '@/components/AppPage';
import { BrandHeader } from '@/components/BrandHeader';
import { EmptyState, ErrorState, LoadingState } from '@/components/QueryState';
import { useColors } from '@/hooks/useColors';
import { errorMessage, formatCents, orderStateLabel } from '@/lib/marketplace';

function OrderCard({ order, isBuyer, onChanged }: { order: MarketplaceOrder; isBuyer: boolean; onChanged: () => void }) {
  const colors = useColors();
  const [showShipForm, setShowShipForm] = useState(false);
  const [carrier, setCarrier] = useState('');
  const [trackingNumber, setTrackingNumber] = useState('');

  const act = useActOnMarketplaceOrder({
    mutation: {
      onSuccess: () => {
        setShowShipForm(false);
        onChanged();
      },
      onError: (error) => Alert.alert('Action not completed', errorMessage(error)),
    },
  });

  const confirm = (title: string, message: string, action: () => void) => {
    Alert.alert(title, message, [
      { text: 'Not yet', style: 'cancel' },
      { text: 'Confirm', onPress: action },
    ]);
  };

  const canConfirmDelivery = isBuyer && order.state === 'delivered' && !order.buyerAcceptedDelivery;
  const canShip = !isBuyer && order.state === 'paid';
  const canCancel = isBuyer && order.state === 'listed';

  return (
    <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <View style={styles.cardHeader}>
        <Text style={[styles.itemName, { color: colors.foreground }]} numberOfLines={2}>{order.bucketName}</Text>
        <Text style={[styles.stateBadge, { color: colors.primary }]}>{orderStateLabel(order.state).toUpperCase()}</Text>
      </View>
      <Text style={[styles.meta, { color: colors.mutedForeground }]}>
        {isBuyer ? `Seller ${order.sellerName}` : `Buyer ${order.buyerName}`}
        {order.quantity && order.quantity > 1 ? ` · Qty ${order.quantity}` : ''}
      </Text>
      <Text style={[styles.meta, { color: colors.mutedForeground }]}>
        Item {formatCents(order.itemCents)} · Shipping {formatCents(order.shippingCents)} · Total {formatCents(order.grossCents)}
      </Text>
      {order.trackingNumber ? (
        <Text style={[styles.meta, { color: colors.mutedForeground }]}>
          {order.carrier ?? 'Carrier'} tracking {order.trackingNumber}
        </Text>
      ) : null}
      {order.shipBy && order.state === 'paid' ? (
        <Text style={[styles.meta, { color: colors.mutedForeground }]}>
          Ship by {new Date(order.shipBy).toLocaleDateString()}
        </Text>
      ) : null}
      {order.createdAt ? (
        <Text style={[styles.meta, { color: colors.mutedForeground }]}>
          Ordered {new Date(order.createdAt).toLocaleDateString()}
        </Text>
      ) : null}

      {canConfirmDelivery ? (
        <Pressable
          accessibilityRole="button"
          testID={`order-confirm-delivery-${order.id}`}
          disabled={act.isPending}
          onPress={() => confirm(
            'Confirm delivery',
            'Confirm you received this item as described. This releases payment to the seller.',
            () => act.mutate({ id: order.id, data: { action: 'confirm_delivery' } }),
          )}
          style={({ pressed }) => [styles.actionButton, { backgroundColor: colors.primary, opacity: act.isPending ? 0.45 : pressed ? 0.82 : 1 }]}
        >
          <Text style={[styles.actionText, { color: colors.primaryForeground }]}>Confirm delivery & release payment</Text>
        </Pressable>
      ) : null}

      {canShip && !showShipForm ? (
        <Pressable
          accessibilityRole="button"
          testID={`order-ship-${order.id}`}
          onPress={() => setShowShipForm(true)}
          style={({ pressed }) => [styles.actionButton, { backgroundColor: colors.primary, opacity: pressed ? 0.82 : 1 }]}
        >
          <Text style={[styles.actionText, { color: colors.primaryForeground }]}>Mark as shipped</Text>
        </Pressable>
      ) : null}
      {canShip && showShipForm ? (
        <View style={styles.shipForm}>
          <TextInput
            accessibilityLabel="Carrier"
            testID={`order-carrier-${order.id}`}
            value={carrier}
            onChangeText={setCarrier}
            placeholder="Carrier (e.g. USPS, UPS)"
            placeholderTextColor={colors.mutedForeground}
            style={[styles.input, { backgroundColor: colors.input, borderColor: colors.border, color: colors.foreground }]}
          />
          <TextInput
            accessibilityLabel="Tracking number"
            testID={`order-tracking-${order.id}`}
            value={trackingNumber}
            onChangeText={setTrackingNumber}
            placeholder="Tracking number"
            placeholderTextColor={colors.mutedForeground}
            autoCapitalize="characters"
            autoCorrect={false}
            style={[styles.input, { backgroundColor: colors.input, borderColor: colors.border, color: colors.foreground }]}
          />
          <Pressable
            accessibilityRole="button"
            testID={`order-ship-submit-${order.id}`}
            disabled={act.isPending || !carrier.trim() || !trackingNumber.trim()}
            onPress={() => act.mutate({
              id: order.id,
              data: { action: 'ship', carrier: carrier.trim(), trackingNumber: trackingNumber.trim() },
            })}
            style={({ pressed }) => [
              styles.actionButton,
              { backgroundColor: colors.primary, opacity: !carrier.trim() || !trackingNumber.trim() || act.isPending ? 0.45 : pressed ? 0.82 : 1 },
            ]}
          >
            <Text style={[styles.actionText, { color: colors.primaryForeground }]}>Save tracking & mark shipped</Text>
          </Pressable>
        </View>
      ) : null}

      {canCancel ? (
        <Pressable
          accessibilityRole="button"
          testID={`order-cancel-${order.id}`}
          disabled={act.isPending}
          onPress={() => confirm(
            'Cancel this checkout',
            'This releases the hold on the listing so someone else can buy it.',
            () => act.mutate({ id: order.id, data: { action: 'cancel' } }),
          )}
          style={({ pressed }) => [styles.cancelButton, { borderColor: colors.border, opacity: act.isPending ? 0.45 : pressed ? 0.75 : 1 }]}
        >
          <Text style={[styles.cancelText, { color: colors.primary }]}>Cancel unpaid checkout</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export default function OrdersScreen() {
  const colors = useColors();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { isLoaded, isSignedIn } = useAuth();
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
  const orders = useGetMarketplaceOrders({
    query: { queryKey: getGetMarketplaceOrdersQueryKey(), enabled: isLoaded && Boolean(isSignedIn), staleTime: 15_000 },
  });

  const myId = profile.data?.id;
  const buying = useMemo(() => (orders.data ?? []).filter((order) => order.buyerId === myId), [orders.data, myId]);
  const selling = useMemo(() => (orders.data ?? []).filter((order) => order.sellerId === myId), [orders.data, myId]);

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: getGetMarketplaceOrdersQueryKey() });
    void queryClient.invalidateQueries({ queryKey: getGetListingsQueryKey() });
  };

  if (!isLoaded) return <LoadingState label="Preparing your collector app…" />;
  if (!isSignedIn) return <Redirect href="/sign-in" />;

  return (
    <AppPage contentStyle={styles.pageContent}>
      <BrandHeader title="My orders" subtitle="Purchases and sales, with delivery-based payment release." />
      <Pressable
        accessibilityRole="button"
        testID="orders-back"
        onPress={() => router.back()}
        style={({ pressed }) => [styles.back, { borderColor: colors.border, opacity: pressed ? 0.7 : 1 }]}
      >
        <Ionicons name="arrow-back" size={18} color={colors.primary} />
        <Text style={{ color: colors.foreground, fontWeight: '700' }}>Back</Text>
      </Pressable>
      {orders.isPending || profile.isPending ? (
        <LoadingState label="Loading your orders…" />
      ) : orders.isError ? (
        <ErrorState onRetry={() => void orders.refetch()} />
      ) : buying.length === 0 && selling.length === 0 ? (
        <EmptyState title="No orders yet" detail="When you buy or sell in the marketplace, your orders will appear here." />
      ) : (
        <>
          {buying.length > 0 ? (
            <View style={styles.section}>
              <Text style={[styles.sectionTitle, { color: colors.foreground }]}>Buying</Text>
              {buying.map((order) => (
                <OrderCard key={order.id} order={order} isBuyer onChanged={refresh} />
              ))}
            </View>
          ) : null}
          {selling.length > 0 ? (
            <View style={styles.section}>
              <Text style={[styles.sectionTitle, { color: colors.foreground }]}>Selling</Text>
              {selling.map((order) => (
                <OrderCard key={order.id} order={order} isBuyer={false} onChanged={refresh} />
              ))}
            </View>
          ) : null}
        </>
      )}
    </AppPage>
  );
}

const styles = StyleSheet.create({
  pageContent: { gap: 15 },
  back: { minHeight: 42, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, borderWidth: 1, borderRadius: 13 },
  section: { gap: 12 },
  sectionTitle: { fontFamily: 'Georgia', fontSize: 19 },
  card: { borderWidth: 1, borderRadius: 18, padding: 15, gap: 7 },
  cardHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  itemName: { flex: 1, fontSize: 15, lineHeight: 20, fontWeight: '700' },
  stateBadge: { fontSize: 9, fontWeight: '800', letterSpacing: 0.8, paddingTop: 4 },
  meta: { fontSize: 12, lineHeight: 18 },
  actionButton: { minHeight: 46, borderRadius: 13, alignItems: 'center', justifyContent: 'center', marginTop: 6, paddingHorizontal: 12 },
  actionText: { fontSize: 13, fontWeight: '800', textAlign: 'center' },
  cancelButton: { minHeight: 42, borderWidth: 1, borderRadius: 13, alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  cancelText: { fontSize: 12, fontWeight: '800' },
  shipForm: { gap: 9, marginTop: 4 },
  input: { height: 46, borderWidth: 1, borderRadius: 13, paddingHorizontal: 12, fontSize: 14 },
});
