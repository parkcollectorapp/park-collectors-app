import { useEffect, useRef } from 'react';
import { getGetMyProfileQueryKey, useGetMyProfile, useSubscribeMemberPush } from '@workspace/api-client-react';
import { existingSubscription, setWorkerOwner, subscriptionBody } from '@/lib/memberPush';

let lastOwner: string | null = null;
let generation = 0;
let chain: Promise<void> = Promise.resolve();

/**
 * Keeps the notification worker's owner in sync with the signed-in collector.
 * Never asks for permission. Logout clears the owner and removes this device's subscription;
 * a new collector re-enrolls an EXISTING subscription only after their profile loads.
 */
export function PushOwnerSync({ identity }: { identity: string }) {
  const signedIn = identity !== 'loading' && identity !== 'signed-out';
  const profile = useGetMyProfile({ query: { queryKey: getGetMyProfileQueryKey(), enabled: signedIn, retry: false } });
  const subscribe = useSubscribeMemberPush({ mutation: { onError: () => undefined } });
  const subscribeRef = useRef(subscribe.mutateAsync);
  subscribeRef.current = subscribe.mutateAsync;
  const memberId = signedIn && profile.data?.id ? profile.data.id : null;

  useEffect(() => {
    if (identity === 'loading' || !('serviceWorker' in navigator)) return;
    // Global generation: only the newest effect may touch the worker owner or re-enroll.
    const gen = ++generation;
    const fresh = () => gen === generation;
    chain = chain.then(async () => {
      try {
        if (!fresh()) return;
        if (identity === 'signed-out') {
          await setWorkerOwner(null);
          if (!fresh()) return;
          if (lastOwner) { const sub = await existingSubscription(); if (fresh()) await sub?.unsubscribe(); }
          if (fresh()) lastOwner = null;
          return;
        }
        if (!memberId) { await setWorkerOwner(null); return; }
        const acked = await setWorkerOwner(memberId);
        if (!fresh() || !acked) return;
        const sub = await existingSubscription();
        if (!fresh()) return;
        if (sub && typeof Notification !== 'undefined' && Notification.permission === 'granted' && lastOwner !== memberId) {
          await subscribeRef.current({ data: subscriptionBody(sub) });
          if (!fresh()) return;
        }
        lastOwner = memberId;
      } catch { /* the account page verifies and shows the real state independently */ }
    });
  }, [identity, memberId]);
  return null;
}
