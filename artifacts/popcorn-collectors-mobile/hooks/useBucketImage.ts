import { useEffect, useState } from 'react';
import { useAuth } from '@clerk/expo';
import { resolvePhotoUrl } from '@/lib/marketplace';

/**
 * Image source for catalog bucket photos.
 *
 * Most catalog photos arrive as relative /api/storage/... paths (337 of the
 * 350 base-catalog photos) — the web app resolves them against its own
 * origin, but a bare relative URI never loads in React Native. The storage
 * endpoint also requires a signed-in, group-confirmed member, so — mirroring
 * useListingImageSource — the Clerk session token rides along as a header
 * for those paths, and callers show their placeholder until it is ready.
 * Third-party absolute URLs (e.g. the Universal catalog) need no header and
 * never receive the token.
 */
export function useBucketImageSource(
  url: string | null | undefined,
): { uri: string; headers?: Record<string, string> } | undefined {
  const { getToken } = useAuth();
  const [token, setToken] = useState<string | null>(null);
  const trimmed = url?.trim() ? url : undefined;
  const needsAuth = Boolean(trimmed && trimmed.includes('/storage/'));

  useEffect(() => {
    let cancelled = false;
    if (!needsAuth) {
      setToken(null);
      return;
    }
    void getToken().then((value) => {
      if (!cancelled) setToken(value);
    });
    return () => {
      cancelled = true;
    };
  }, [needsAuth, trimmed, getToken]);

  if (!trimmed) return undefined;
  const uri = resolvePhotoUrl(trimmed);
  if (!needsAuth) return { uri };
  // Wait for the token before rendering so the first request is authenticated.
  if (!token) return undefined;
  return { uri, headers: { Authorization: `Bearer ${token}` } };
}
