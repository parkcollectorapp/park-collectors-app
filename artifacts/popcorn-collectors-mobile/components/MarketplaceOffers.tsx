import React, { useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useUser } from '@clerk/expo';
import { useQueryClient } from '@tanstack/react-query';
import {
  getGetListingsQueryKey,
  getGetMarketplaceOffersQueryKey,
  getGetMyProfileQueryKey,
  useCreateMarketplaceOffer,
  useGetListings,
  useGetMarketplaceOffers,
  useGetMyProfile,
  useRespondMarketplaceOffer,
  type Listing,
  type MarketplaceOffer,
  type MarketplaceOfferItemPrice,
} from '@workspace/api-client-react';
import { LoadingState } from '@/components/QueryState';
import { useColors } from '@/hooks/useColors';
import { paymentRequestOptions } from '@/lib/marketplace';
import {
  awaitingMe,
  canRespond,
  centsLabel,
  errText,
  isOpen,
  MAX_CENTS,
  offerStatusLabel,
  parseOfferCents,
} from '@/lib/offers';
import { openWebsite } from '@/lib/website';

/**
 * Native port of the web app's components/MarketplaceOffers.tsx: the same
 * copy, eligibility rules, and request shapes, restyled with the app's
 * design tokens. The create/respond POSTs pass the server's Origin gate, so
 * both mutations are created with paymentRequestOptions() — the same helper
 * the native checkout uses.
 *
 * Known parity gaps (deliberate, mirroring what the native app has today):
 * - Bundle offers can be responded to (including the itemized counter) but
 *   not created here: on the web, bundle creation lives in the bundle
 *   builder and the multi-line checkout cross-sell, which the native app
 *   does not have yet.
 * - An accepted bundle offer checks out on the website (native checkout is
 *   single-listing only); an accepted single-listing offer routes to the
 *   native checkout, which applies the accepted price automatically.
 * - There is no withdraw action — the web UI has none either.
 */

const SHIPPING_NOTE = 'Offers cover the item price only. Shipping is calculated separately at checkout.';

function useOffers(enabled = true) {
  return useGetMarketplaceOffers({
    query: { queryKey: getGetMarketplaceOffersQueryKey(), enabled, refetchInterval: 10_000 },
  });
}

function OfferAmountModal({
  title,
  eyebrow,
  note,
  submitLabel,
  busy,
  error,
  onSubmit,
  close,
  testPrefix,
  amountLabel = 'Item price offer (USD)',
}: {
  title: string;
  eyebrow: string;
  note: string;
  submitLabel: string;
  busy: boolean;
  error: string;
  onSubmit: (cents: number) => void;
  close: () => void;
  testPrefix: string;
  amountLabel?: string;
}) {
  const colors = useColors();
  const [value, setValue] = useState('');
  const [local, setLocal] = useState('');
  const submit = () => {
    const r = parseOfferCents(value);
    if ('error' in r) {
      setLocal(r.error);
      return;
    }
    setLocal('');
    onSubmit(r.cents);
  };
  return (
    <Modal visible transparent animationType="fade" onRequestClose={close}>
      <View style={styles.backdrop}>
        <View style={[styles.modalCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={styles.modalHead}>
            <View style={styles.modalHeadCopy}>
              <Text style={[styles.eyebrow, { color: colors.primary }]}>{eyebrow}</Text>
              <Text style={[styles.modalTitle, { color: colors.foreground }]}>{title}</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              testID={`button-close-${testPrefix}`}
              disabled={busy}
              onPress={close}
              style={({ pressed }) => [styles.closeButton, { borderColor: colors.border, opacity: busy ? 0.45 : pressed ? 0.7 : 1 }]}
            >
              <Text style={[styles.closeText, { color: colors.foreground }]}>Close</Text>
            </Pressable>
          </View>
          <Text style={[styles.fieldLabel, { color: colors.foreground }]}>{amountLabel}</Text>
          <View style={[styles.amountWrap, { backgroundColor: colors.input, borderColor: colors.border }]}>
            <Text style={[styles.amountPrefix, { color: colors.mutedForeground }]}>$</Text>
            <TextInput
              accessibilityLabel={amountLabel}
              testID={`input-${testPrefix}-amount`}
              value={value}
              editable={!busy}
              onChangeText={(text) => {
                setValue(text);
                setLocal('');
              }}
              placeholder="0.00"
              placeholderTextColor={colors.mutedForeground}
              keyboardType="decimal-pad"
              autoFocus
              style={[styles.amountInput, { color: colors.foreground }]}
            />
          </View>
          <Text style={[styles.meta, { color: colors.mutedForeground }]}>{note}</Text>
          <Pressable
            accessibilityRole="button"
            testID={`button-submit-${testPrefix}`}
            disabled={busy}
            onPress={submit}
            style={({ pressed }) => [styles.goldButton, { backgroundColor: colors.primary, opacity: busy ? 0.45 : pressed ? 0.82 : 1 }]}
          >
            <Text style={[styles.goldButtonText, { color: colors.primaryForeground }]}>{busy ? 'Sending…' : submitLabel}</Text>
          </Pressable>
          {local || error ? (
            <Text style={[styles.formError, { color: colors.destructive }]}>{local || error}</Text>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

function BundleCounterModal({
  offer,
  listings,
  busy,
  error,
  onSubmit,
  close,
}: {
  offer: MarketplaceOffer;
  listings?: Listing[];
  busy: boolean;
  error: string;
  onSubmit: (amountCents: number, itemPrices: MarketplaceOfferItemPrice[]) => void;
  close: () => void;
}) {
  const colors = useColors();
  const [values, setValues] = useState<Record<number, string>>(() =>
    Object.fromEntries((offer.bundleItemPrices ?? []).map((item) => [item.listingId, (item.amountCents / 100).toFixed(2)])),
  );
  const [local, setLocal] = useState('');
  const details = offer.bundleListingIds.map((listingId, index) => {
    const listing = listings?.find((item) => Number(item.id) === listingId);
    return {
      listingId,
      title: listing?.itemTitle || listing?.bucketName || offer.bundleTitles[index] || `Bundle item ${index + 1}`,
      askingCents: listing ? Math.round(listing.price * 100) : undefined,
    };
  });
  const submit = () => {
    const parsed = details.map((item) => ({ listingId: item.listingId, parsed: parseOfferCents(values[item.listingId] ?? '') }));
    const invalid = parsed.find((item) => 'error' in item.parsed);
    if (invalid) {
      setLocal(`${details.find((item) => item.listingId === invalid.listingId)?.title ?? 'Each item'} needs a valid price.`);
      return;
    }
    const itemPrices = parsed.map((item) => ({
      listingId: item.listingId,
      amountCents: (item.parsed as { cents: number }).cents,
    }));
    const amountCents = itemPrices.reduce((sum, item) => sum + item.amountCents, 0);
    if (!Number.isSafeInteger(amountCents) || amountCents > MAX_CENTS) {
      setLocal(`The bundle total cannot exceed ${centsLabel(MAX_CENTS)}.`);
      return;
    }
    setLocal('');
    onSubmit(amountCents, itemPrices);
  };
  const parsedValues = details.map((item) => parseOfferCents(values[item.listingId] ?? ''));
  const totalCents = parsedValues.every((item): item is { cents: number } => 'cents' in item)
    ? parsedValues.reduce((sum, item) => sum + item.cents, 0)
    : 0;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={close}>
      <View style={styles.backdrop}>
        <View style={[styles.modalCard, styles.bundleModalCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={styles.modalHead}>
            <View style={styles.modalHeadCopy}>
              <Text style={[styles.eyebrow, { color: colors.primary }]}>ITEM-BY-ITEM COUNTER</Text>
              <Text style={[styles.modalTitle, { color: colors.foreground }]}>Counter this bundle</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              testID={`button-close-bundle-counter-${offer.id}`}
              disabled={busy}
              onPress={close}
              style={({ pressed }) => [styles.closeButton, { borderColor: colors.border, opacity: busy ? 0.45 : pressed ? 0.7 : 1 }]}
            >
              <Text style={[styles.closeText, { color: colors.foreground }]}>Close</Text>
            </Pressable>
          </View>
          <Text style={[styles.meta, { color: colors.mutedForeground }]}>
            Set a price for every item. The counter total is their sum; shipping is calculated separately.
          </Text>
          <ScrollView style={styles.bundleItems} keyboardShouldPersistTaps="handled">
            {details.map((item) => (
              <View key={item.listingId} style={styles.bundleRow}>
                <View style={styles.bundleRowCopy}>
                  <Text style={[styles.bundleRowTitle, { color: colors.foreground }]}>{item.title}</Text>
                  {item.askingCents !== undefined ? (
                    <Text style={[styles.meta, { color: colors.mutedForeground }]}>Listed at {centsLabel(item.askingCents)}</Text>
                  ) : null}
                </View>
                <View style={[styles.amountWrap, styles.bundleAmountWrap, { backgroundColor: colors.input, borderColor: colors.border }]}>
                  <Text style={[styles.amountPrefix, { color: colors.mutedForeground }]}>$</Text>
                  <TextInput
                    accessibilityLabel={`Counter price for ${item.title}`}
                    testID={`input-bundle-counter-${offer.id}-${item.listingId}`}
                    value={values[item.listingId] ?? ''}
                    editable={!busy}
                    onChangeText={(text) => {
                      setValues((current) => ({ ...current, [item.listingId]: text }));
                      setLocal('');
                    }}
                    placeholder="0.00"
                    placeholderTextColor={colors.mutedForeground}
                    keyboardType="decimal-pad"
                    style={[styles.amountInput, { color: colors.foreground }]}
                  />
                </View>
              </View>
            ))}
          </ScrollView>
          <View style={styles.bundleTotalRow}>
            <Text style={[styles.fieldLabel, { color: colors.foreground }]}>Counter total</Text>
            <Text testID={`text-bundle-counter-total-${offer.id}`} style={[styles.bundleTotal, { color: colors.foreground }]}>
              {centsLabel(totalCents)}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            testID={`button-submit-bundle-counter-${offer.id}`}
            disabled={busy || details.length < 2}
            onPress={submit}
            style={({ pressed }) => [
              styles.goldButton,
              { backgroundColor: colors.primary, opacity: busy || details.length < 2 ? 0.45 : pressed ? 0.82 : 1 },
            ]}
          >
            <Text style={[styles.goldButtonText, { color: colors.primaryForeground }]}>
              {busy ? 'Sending…' : 'Send itemized counteroffer'}
            </Text>
          </Pressable>
          {local || error ? (
            <Text style={[styles.formError, { color: colors.destructive }]}>{local || error}</Text>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

/** Buyer "Make an offer" button for a listing. */
export function MakeOfferButton({ item, isOwn, signedIn = true }: { item: Listing; isOwn: boolean; signedIn?: boolean }) {
  const colors = useColors();
  const qc = useQueryClient();
  const create = useCreateMarketplaceOffer({ request: paymentRequestOptions() });
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const eligible =
    signedIn &&
    !isOwn &&
    (item.type === 'sale' || item.type === 'both') &&
    (item.status ?? 'listed') === 'listed' &&
    item.reviewStatus === 'approved';
  if (!eligible) return null;
  const submit = (amountCents: number) => {
    setError('');
    create.mutate(
      { data: { listingId: Number(item.id), amountCents } },
      {
        onSuccess: () => {
          setOpen(false);
          void qc.invalidateQueries({ queryKey: getGetMarketplaceOffersQueryKey() });
        },
        onError: (e) => setError(errText(e, 'Your offer could not be sent. Please try again.')),
      },
    );
  };
  return (
    <>
      <Pressable
        accessibilityRole="button"
        testID={`button-make-offer-${item.id}`}
        onPress={() => {
          setError('');
          setOpen(true);
        }}
        style={({ pressed }) => [styles.quietButton, { borderColor: colors.border, opacity: pressed ? 0.75 : 1 }]}
      >
        <Ionicons name="cash-outline" size={15} color={colors.foreground} />
        <Text style={[styles.quietButtonText, { color: colors.foreground }]}>Make an offer</Text>
      </Pressable>
      {open ? (
        <OfferAmountModal
          title="Make an offer"
          eyebrow={item.bucketName}
          note={`Listed at ${centsLabel(Math.round(item.price * 100))}. ${SHIPPING_NOTE} The seller can accept, decline, or counter.`}
          submitLabel="Send offer"
          busy={create.isPending}
          error={error}
          onSubmit={submit}
          close={() => setOpen(false)}
          testPrefix="offer"
        />
      ) : null}
    </>
  );
}

function OfferCard({
  offer,
  meId,
  listing,
  bundleListings,
}: {
  offer: MarketplaceOffer;
  meId?: string;
  listing?: Listing;
  bundleListings?: Listing[];
}) {
  const colors = useColors();
  const router = useRouter();
  const qc = useQueryClient();
  const respond = useRespondMarketplaceOffer({ request: paymentRequestOptions() });
  const [error, setError] = useState('');
  const [counterOpen, setCounterOpen] = useState(false);
  const isBuyer = meId === offer.buyerId;
  const mine = canRespond(offer, meId);
  const submitResponse = (
    action: 'accept' | 'decline' | 'counter',
    amountCents?: number,
    bundleItemPrices?: MarketplaceOfferItemPrice[],
  ) => {
    setError('');
    respond.mutate(
      {
        id: offer.id,
        data: {
          version: offer.version,
          action,
          ...(amountCents ? { amountCents } : {}),
          ...(bundleItemPrices ? { bundleItemPrices } : {}),
        },
      },
      {
        onSuccess: () => {
          setCounterOpen(false);
          void qc.invalidateQueries({ queryKey: getGetMarketplaceOffersQueryKey() });
          void qc.invalidateQueries({ queryKey: getGetListingsQueryKey() });
        },
        onError: (e) => {
          setError(errText(e, 'That response could not be saved. The offer may have changed; refresh and try again.'));
          void qc.invalidateQueries({ queryKey: getGetMarketplaceOffersQueryKey() });
        },
      },
    );
  };
  const run = (
    action: 'accept' | 'decline' | 'counter',
    amountCents?: number,
    bundleItemPrices?: MarketplaceOfferItemPrice[],
  ) => {
    if (action === 'decline') {
      Alert.alert('Decline this offer?', 'This ends the negotiation.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Decline', style: 'destructive', onPress: () => submitResponse('decline') },
      ]);
      return;
    }
    submitResponse(action, amountCents, bundleItemPrices);
  };
  const pendingAction = respond.isPending ? respond.variables?.data.action : undefined;
  const waitingOn = offer.proposerId === offer.buyerId ? offer.sellerName : offer.buyerName;
  const bundled = (offer.bundleListingIds?.length ?? 0) > 1;
  const listingBuyable =
    listing &&
    (listing.status ?? 'listed') === 'listed' &&
    listing.reviewStatus === 'approved' &&
    (!bundled ||
      (bundleListings?.length === offer.bundleListingIds.length &&
        bundleListings.every((item) => (item.status ?? 'listed') === 'listed' && item.reviewStatus === 'approved')));
  return (
    <View
      testID={`card-offer-${offer.id}`}
      style={[
        styles.offerCard,
        { backgroundColor: colors.card, borderColor: mine ? colors.primary : colors.border },
      ]}
    >
      <View style={styles.offerCardTop}>
        <Text
          testID={`status-offer-${offer.id}`}
          style={[
            styles.statusPill,
            {
              color: offer.available ? colors.primary : colors.destructive,
              borderColor: offer.available ? colors.border : colors.destructive,
              backgroundColor: colors.muted,
            },
          ]}
        >
          {offer.available ? (offerStatusLabel[offer.status] ?? offer.status) : 'Listing unavailable'}
        </Text>
        <Text style={[styles.offerRole, { color: colors.mutedForeground }]}>
          {isBuyer ? `You are buying from ${offer.sellerName}` : `${offer.buyerName} is buying from you`}
        </Text>
      </View>
      <Text style={[styles.offerTitle, { color: colors.foreground }]}>{offer.title}</Text>
      {bundled ? (
        <Text testID={`text-offer-bundle-items-${offer.id}`} style={[styles.meta, { color: colors.mutedForeground }]}>
          Includes: {offer.bundleTitles.join(' · ')}
        </Text>
      ) : null}
      {bundled && offer.bundleItemPrices?.length === offer.bundleListingIds.length && offer.bundleItemPrices.length > 0 ? (
        <View testID={`list-offer-item-prices-${offer.id}`} style={styles.itemPrices}>
          {offer.bundleItemPrices.map((item) => (
            <Text key={item.listingId} style={[styles.meta, { color: colors.mutedForeground }]}>
              {offer.bundleTitles[offer.bundleListingIds.indexOf(item.listingId)] ?? 'Bundle item'}{' '}
              <Text style={[styles.itemPriceAmount, { color: colors.foreground }]}>{centsLabel(item.amountCents)}</Text>
            </Text>
          ))}
        </View>
      ) : null}
      <View style={styles.offerAmount}>
        <Text style={[styles.meta, { color: colors.mutedForeground }]}>
          {offer.proposerId === meId ? 'Your proposal' : 'Their proposal'}
        </Text>
        <Text testID={`text-offer-amount-${offer.id}`} style={[styles.offerAmountValue, { color: colors.foreground }]}>
          {centsLabel(offer.amountCents)}
        </Text>
        <Text style={[styles.meta, { color: colors.mutedForeground }]}>
          {bundled ? 'bundle total' : 'item only'} · shipping separate
        </Text>
      </View>
      {!offer.available && isOpen(offer) ? (
        <Text style={[styles.meta, { color: colors.destructive }]}>
          This listing is no longer available, so this offer cannot continue.
        </Text>
      ) : null}
      {offer.available && isOpen(offer) && !mine ? (
        <Text style={[styles.meta, { color: colors.mutedForeground }]}>Waiting for {waitingOn} to respond.</Text>
      ) : null}
      {offer.status === 'declined' ? (
        <Text style={[styles.meta, { color: colors.mutedForeground }]}>This negotiation was declined and is closed.</Text>
      ) : null}
      {offer.status === 'accepted' && !isBuyer ? (
        <Text style={[styles.meta, { color: colors.mutedForeground }]}>
          Accepted. The buyer can check out at this price. Acceptance does not reserve the listing.
        </Text>
      ) : null}
      {offer.status === 'accepted' && isBuyer ? (
        offer.available && listingBuyable ? (
          <>
            <Text style={[styles.meta, { color: colors.mutedForeground }]}>
              Accepted. {bundled ? 'Your bundle total' : 'Your item price'} of {centsLabel(offer.amountCents)} is applied at
              checkout; shipping is added there. {bundled ? 'This covers one of each included listing. ' : ''}Acceptance
              does not reserve the listing.
            </Text>
            {bundled ? (
              <Pressable
                accessibilityRole="button"
                testID={`button-offer-checkout-${offer.id}`}
                onPress={() => void openWebsite('/offers')}
                style={({ pressed }) => [styles.goldButton, { backgroundColor: colors.primary, opacity: pressed ? 0.82 : 1 }]}
              >
                <Text style={[styles.goldButtonText, { color: colors.primaryForeground }]}>Check out on the website</Text>
              </Pressable>
            ) : (
              <Pressable
                accessibilityRole="button"
                testID={`button-offer-checkout-${offer.id}`}
                onPress={() => {
                  if (listing) router.push({ pathname: '/listing/checkout/[id]', params: { id: listing.id } });
                }}
                style={({ pressed }) => [styles.goldButton, { backgroundColor: colors.primary, opacity: pressed ? 0.82 : 1 }]}
              >
                <Text style={[styles.goldButtonText, { color: colors.primaryForeground }]}>Checkout at accepted price</Text>
              </Pressable>
            )}
          </>
        ) : (
          <Text style={[styles.meta, { color: colors.destructive }]}>
            Accepted, but the listing is no longer available for checkout.
          </Text>
        )
      ) : null}
      {mine ? (
        <View style={styles.offerActions}>
          <Pressable
            accessibilityRole="button"
            testID={`button-accept-offer-${offer.id}`}
            disabled={respond.isPending}
            onPress={() => run('accept')}
            style={({ pressed }) => [
              styles.actionButton,
              styles.actionFlex,
              { backgroundColor: colors.primary, opacity: respond.isPending ? 0.45 : pressed ? 0.82 : 1 },
            ]}
          >
            <Text style={[styles.actionText, { color: colors.primaryForeground }]}>
              {pendingAction === 'accept' ? 'Accepting…' : 'Accept'}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            testID={`button-counter-offer-${offer.id}`}
            disabled={respond.isPending}
            onPress={() => setCounterOpen(true)}
            style={({ pressed }) => [
              styles.actionButton,
              styles.actionFlex,
              { borderColor: colors.border, borderWidth: 1, opacity: respond.isPending ? 0.45 : pressed ? 0.75 : 1 },
            ]}
          >
            <Text style={[styles.actionText, { color: colors.foreground }]}>Counter</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            testID={`button-decline-offer-${offer.id}`}
            disabled={respond.isPending}
            onPress={() => run('decline')}
            style={({ pressed }) => [styles.actionButton, { opacity: respond.isPending ? 0.45 : pressed ? 0.75 : 1 }]}
          >
            <Text style={[styles.actionText, { color: colors.destructive }]}>
              {pendingAction === 'decline' ? 'Declining…' : 'Decline'}
            </Text>
          </Pressable>
        </View>
      ) : null}
      {error ? <Text style={[styles.formError, { color: colors.destructive }]}>{error}</Text> : null}
      {counterOpen ? (
        bundled ? (
          <BundleCounterModal
            offer={offer}
            listings={bundleListings}
            busy={respond.isPending}
            error={error}
            onSubmit={(total, items) => run('counter', total, items)}
            close={() => setCounterOpen(false)}
          />
        ) : (
          <OfferAmountModal
            title="Send a counteroffer"
            eyebrow={offer.title}
            note={`Current proposal ${centsLabel(offer.amountCents)}. ${SHIPPING_NOTE}`}
            submitLabel="Send counteroffer"
            busy={respond.isPending}
            error={error}
            onSubmit={(c) => run('counter', c)}
            close={() => setCounterOpen(false)}
            testPrefix={`counter-${offer.id}`}
          />
        )
      ) : null}
    </View>
  );
}

/** Private offers inbox for the signed-in buyer/seller. */
export function MarketplaceOffersPanel({ enabled = true }: { enabled?: boolean }) {
  const colors = useColors();
  const { user } = useUser();
  const userId = user?.id;
  const { data: me } = useGetMyProfile({
    query: {
      queryKey: [...getGetMyProfileQueryKey(), userId ?? 'anonymous'],
      enabled: enabled && Boolean(userId),
      retry: false,
    },
  });
  const { data: offers, isLoading, isError, refetch } = useOffers(enabled && Boolean(me));
  const { data: listings } = useGetListings({
    query: { queryKey: getGetListingsQueryKey(), enabled: enabled && Boolean(me) },
  });
  const [showArchived, setShowArchived] = useState(false);
  if (!enabled || !me) return null;
  const all = offers ?? [];
  const waiting = awaitingMe(all, me.id);
  const active = all.filter(isOpen);
  const archived = all.filter((o) => !isOpen(o));
  const shown = showArchived ? archived : active;
  const byId = new Map((listings ?? []).map((l) => [String(l.id), l]));
  return (
    <View testID="panel-offers" style={[styles.panel, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <View style={styles.panelHead}>
        <View style={styles.panelHeadCopy}>
          <View style={styles.eyebrowRow}>
            <Ionicons name="pricetag-outline" size={12} color={colors.primary} />
            <Text style={[styles.eyebrow, { color: colors.primary }]}>PRIVATE NEGOTIATIONS</Text>
          </View>
          <Text style={[styles.panelTitle, { color: colors.foreground }]}>Offers</Text>
        </View>
        <Text testID="text-offers-pending" style={[styles.countChip, { color: colors.foreground, borderColor: colors.border }]}>
          {showArchived ? `${archived.length} archived` : `${waiting.length} awaiting you`}
        </Text>
      </View>
      {!showArchived && waiting.length > 0 ? (
        <View testID="alert-offers" style={[styles.alertRow, { backgroundColor: colors.secondary, borderColor: colors.border }]}>
          <Ionicons name="notifications-outline" size={15} color={colors.primary} />
          <Text style={[styles.meta, styles.alertText, { color: colors.foreground }]}>
            {waiting.length === 1
              ? 'An offer is waiting for your response.'
              : `${waiting.length} offers are waiting for your response.`}
          </Text>
        </View>
      ) : null}
      {isLoading ? (
        <LoadingState label="Loading offers…" />
      ) : isError ? (
        <View style={styles.emptyNotice}>
          <Text style={[styles.meta, { color: colors.mutedForeground }]}>Offers could not be loaded.</Text>
          <Pressable
            accessibilityRole="button"
            testID="button-retry-offers"
            onPress={() => void refetch()}
            style={({ pressed }) => [styles.quietButton, { borderColor: colors.border, opacity: pressed ? 0.75 : 1 }]}
          >
            <Text style={[styles.quietButtonText, { color: colors.foreground }]}>Try again</Text>
          </Pressable>
        </View>
      ) : !shown.length ? (
        <View style={styles.emptyNotice}>
          <Ionicons name="cash-outline" size={22} color={colors.primary} />
          <Text style={[styles.meta, styles.emptyText, { color: colors.mutedForeground }]}>
            {showArchived
              ? 'No archived offers yet.'
              : all.length
                ? 'No active offers. Accepted and declined offers are in your archive.'
                : 'No offers yet. Use Make an offer on a sale listing to start a private negotiation.'}
          </Text>
        </View>
      ) : (
        <View style={styles.offersList}>
          {shown.map((o) => (
            <OfferCard
              key={o.id}
              offer={o}
              meId={me.id}
              listing={byId.get(String(o.listingId))}
              bundleListings={
                (o.bundleListingIds?.length ?? 0) > 1
                  ? o.bundleListingIds.map((id) => byId.get(String(id))).filter((item): item is Listing => Boolean(item))
                  : undefined
              }
            />
          ))}
        </View>
      )}
      {archived.length > 0 ? (
        <Pressable
          accessibilityRole="button"
          testID="button-toggle-archived-offers"
          onPress={() => setShowArchived(!showArchived)}
          style={({ pressed }) => [styles.toggleArchived, { opacity: pressed ? 0.7 : 1 }]}
        >
          <Text style={[styles.quietButtonText, { color: colors.primary }]}>
            {showArchived ? 'Back to active offers' : `View ${archived.length} archived`}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(4, 4, 16, 0.72)', justifyContent: 'center', padding: 20 },
  modalCard: { borderWidth: 1, borderRadius: 18, padding: 18, gap: 12 },
  bundleModalCard: { maxHeight: '88%' },
  modalHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  modalHeadCopy: { flex: 1, gap: 3 },
  eyebrow: { fontSize: 9, letterSpacing: 1.25, fontWeight: '800' },
  eyebrowRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  modalTitle: { fontFamily: 'Georgia', fontSize: 20, lineHeight: 26 },
  closeButton: { minHeight: 36, borderWidth: 1, borderRadius: 11, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  closeText: { fontSize: 12, fontWeight: '700' },
  fieldLabel: { fontSize: 13, fontWeight: '700' },
  amountWrap: { height: 48, borderWidth: 1, borderRadius: 13, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 6 },
  amountPrefix: { fontSize: 15, fontWeight: '700' },
  amountInput: { flex: 1, height: '100%', fontSize: 15 },
  meta: { fontSize: 12, lineHeight: 18 },
  formError: { fontSize: 12, lineHeight: 18, fontWeight: '600' },
  goldButton: { minHeight: 48, borderRadius: 13, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 },
  goldButtonText: { fontSize: 13, fontWeight: '800', textAlign: 'center' },
  quietButton: { minHeight: 46, borderWidth: 1, borderRadius: 13, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingHorizontal: 14 },
  quietButtonText: { fontSize: 13, fontWeight: '700' },
  bundleItems: { flexGrow: 0 },
  bundleRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 7 },
  bundleRowCopy: { flex: 1, gap: 2 },
  bundleRowTitle: { fontSize: 13, lineHeight: 18, fontWeight: '700' },
  bundleAmountWrap: { width: 118 },
  bundleTotalRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  bundleTotal: { fontSize: 16, fontWeight: '800' },
  panel: { borderWidth: 1, borderRadius: 18, padding: 15, gap: 12 },
  panelHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  panelHeadCopy: { flex: 1, gap: 3 },
  panelTitle: { fontFamily: 'Georgia', fontSize: 19 },
  countChip: { fontSize: 11, fontWeight: '700', borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5, overflow: 'hidden' },
  alertRow: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: 13, paddingHorizontal: 12, paddingVertical: 9 },
  alertText: { flex: 1 },
  emptyNotice: { alignItems: 'center', gap: 10, paddingVertical: 14 },
  emptyText: { textAlign: 'center' },
  offersList: { gap: 12 },
  offerCard: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 8 },
  offerCardTop: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  statusPill: { fontSize: 10, fontWeight: '800', letterSpacing: 0.6, borderWidth: 1, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 4, overflow: 'hidden' },
  offerRole: { fontSize: 12, lineHeight: 18, flexShrink: 1 },
  offerTitle: { fontFamily: 'Georgia', fontSize: 17, lineHeight: 23 },
  itemPrices: { gap: 2 },
  itemPriceAmount: { fontWeight: '700' },
  offerAmount: { gap: 1 },
  offerAmountValue: { fontSize: 20, lineHeight: 26, fontWeight: '800' },
  offerActions: { flexDirection: 'row', gap: 8, marginTop: 4 },
  actionButton: { minHeight: 44, borderRadius: 13, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  actionFlex: { flex: 1 },
  actionText: { fontSize: 13, fontWeight: '800' },
  toggleArchived: { alignSelf: 'center', minHeight: 40, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
});
