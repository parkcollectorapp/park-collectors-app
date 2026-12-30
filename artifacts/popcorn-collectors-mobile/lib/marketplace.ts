import { useEffect, useState } from 'react';
import { useAuth } from '@clerk/expo';
import type { Listing, MarketplaceOrder } from '@workspace/api-client-react';

/**
 * Marketplace helpers shared by the native marketplace screens.
 *
 * Payment model (verified against artifacts/api-server at 7c55cfa):
 * the API never returns a Stripe PaymentIntent client secret. Checkout is a
 * hosted Stripe Checkout session — POST /collectors/marketplace/listings/:id/checkout
 * returns { url } and the web app navigates the browser to it. The native app
 * opens that URL in expo-web-browser instead.
 *
 * Origin gate: the marketplace shipping-quote / checkout / onboard routes call
 * originFor() on the server, which rejects the request unless the Origin
 * header matches the server's allowlist (POPCORN_APP_URL origin /
 * REPLIT_DOMAINS). Browsers send Origin automatically; React Native's fetch
 * does not, so native payment calls must send it explicitly. React Native's
 * network stack permits setting the Origin header (it is only a forbidden
 * header inside web browsers). This must be re-verified on a real device
 * build — see expo-marketplace-build.md.
 */

const apiDomain = process.env.EXPO_PUBLIC_DOMAIN;

export function apiOrigin(): string | null {
  return apiDomain ? `https://${apiDomain}` : null;
}

/** Extra fetch options for marketplace payment calls (adds the Origin header). */
export function paymentRequestOptions(): { headers: Record<string, string> } | undefined {
  const origin = apiOrigin();
  return origin ? { headers: { Origin: origin } } : undefined;
}

/** Listing photo URLs arrive as relative /api paths for uploaded photos. */
export function resolvePhotoUrl(url: string): string {
  if (/^https?:\/\//i.test(url)) return url;
  const origin = apiOrigin();
  return origin ? `${origin}${url.startsWith('/') ? '' : '/'}${url}` : url;
}

/**
 * Uploaded listing photos are served by an authenticated endpoint, so a plain
 * <Image> request needs the Clerk session token as a header. Catalog images
 * are public absolute URLs and need nothing.
 */
export function useListingImageSource(url: string | undefined): { uri: string; headers?: Record<string, string> } | undefined {
  const { getToken } = useAuth();
  const [token, setToken] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!url || !url.includes('/listing-photos/')) {
      setToken(null);
      return;
    }
    void getToken().then((value) => {
      if (!cancelled) setToken(value);
    });
    return () => {
      cancelled = true;
    };
  }, [url, getToken]);

  if (!url) return undefined;
  const uri = resolvePhotoUrl(url);
  if (!url.includes('/listing-photos/')) return { uri };
  // Wait for the token before rendering so the first request is authenticated.
  if (!token) return undefined;
  return { uri, headers: { Authorization: `Bearer ${token}` } };
}

export function formatMoney(dollars: number): string {
  return `$${dollars.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatCents(cents: number): string {
  return formatMoney(cents / 100);
}

export function listingTitle(listing: Listing): string {
  return listing.listingTitle || listing.itemTitle || listing.bucketName;
}

export function orderStateLabel(state: string): string {
  const labels: Record<string, string> = {
    listed: 'Awaiting payment',
    paid: 'Paid — awaiting shipment',
    shipped: 'Shipped',
    delivered: 'Delivered',
    released: 'Completed',
    canceled: 'Canceled',
    refunded: 'Refunded',
    refund_pending: 'Refund pending',
    disputed: 'Issue reported',
    needs_action: 'Needs attention',
    review: 'In review',
  };
  return labels[state] ?? state.replace(/_/g, ' ');
}

export function isOrderForBuyer(order: MarketplaceOrder, profileId: string | undefined): boolean {
  return Boolean(profileId) && order.buyerId === profileId;
}

export function errorMessage(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (error && typeof error === 'object') {
    const candidate = error as { message?: unknown; error?: unknown };
    if (typeof candidate.error === 'string' && candidate.error) return candidate.error;
    if (typeof candidate.message === 'string' && candidate.message) return candidate.message;
  }
  return fallback;
}
