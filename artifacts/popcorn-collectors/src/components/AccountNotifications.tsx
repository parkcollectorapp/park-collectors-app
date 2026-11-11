import { useEffect, useRef, useState } from 'react';
import { Link, useSearch } from 'wouter';
import { BellRing, LoaderCircle, Mail, Smartphone, TriangleAlert } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import {
  getGetMemberNotificationSettingsQueryKey, getGetMyProfileQueryKey, useGetMemberNotificationSettings, useGetMyProfile,
  useSubscribeMemberPush, useUnsubscribeMemberPush, useUpdateMemberNotificationSettings,
} from '@workspace/api-client-react';
import {
  existingSubscription, pushSupport, registerPushWorker, setWorkerOwner, subscriptionBody, urlBase64ToUint8Array,
} from '@/lib/memberPush';
import './account-notifications.css';
import { useNotificationUnread } from '../lib/notificationReadState';
import { NotificationCountBadge } from './NotificationCountBadge';

type DeviceState = 'checking' | 'unsupported' | 'needs-home-screen' | 'denied' | 'off' | 'on' | 'working';

export function AccountNotifications() {
  const search=useSearch();
  const panelRef=useRef<HTMLElement>(null);
  useEffect(()=>{
    if (new URLSearchParams(search).get('section')==='notifications')
      panelRef.current?.scrollIntoView({block:'start',behavior:'smooth'});
  },[search]);
  const qc = useQueryClient();
  const settings = useGetMemberNotificationSettings({ query: { queryKey: getGetMemberNotificationSettingsQueryKey(), retry: 1 } });
  const profile = useGetMyProfile({ query: { queryKey: getGetMyProfileQueryKey(), retry: false } });
  const update = useUpdateMemberNotificationSettings({ mutation: { onError: () => undefined } });
  const subscribe = useSubscribeMemberPush({ mutation: { onError: () => undefined } });
  const unsubscribe = useUnsubscribeMemberPush({ mutation: { onError: () => undefined } });
  const [device, setDevice] = useState<DeviceState>('checking');
  const [error, setError] = useState('');
  const [emailError, setEmailError] = useState('');

  const memberId = profile.data?.id;
  const unreadNotifications = useNotificationUnread(memberId);
  const subscribeRef = useRef(subscribe.mutateAsync);
  subscribeRef.current = subscribe.mutateAsync;
  // Privacy guard: async work must stop if the page unmounts or the member changes mid-flight.
  const aliveRef = useRef(true);
  const memberRef = useRef(memberId);
  memberRef.current = memberId;
  useEffect(() => { aliveRef.current = true; return () => { aliveRef.current = false; }; }, []);

  // Existing native subscription is only shown as ON after the worker owner is acknowledged
  // and the server confirms it. Never prompts; never unsubscribes the existing device here.
  useEffect(() => {
    let live = true;
    void (async () => {
      const support = pushSupport();
      if (support !== 'supported') { if (live) setDevice(support); return; }
      if (Notification.permission === 'denied') { if (live) setDevice('denied'); return; }
      let sub: PushSubscription | null = null;
      try { sub = await existingSubscription(); } catch { sub = null; }
      if (!live) return;
      if (!sub || Notification.permission !== 'granted') { setDevice('off'); return; }
      if (!memberId) { setDevice('checking'); return; }
      try {
        if (!live || !aliveRef.current) return;
        if (!(await setWorkerOwner(memberId))) throw new Error('owner');
        if (!live) return;
        await subscribeRef.current({ data: subscriptionBody(sub) });
        if (live) setDevice('on');
      } catch {
        if (!live) return;
        setDevice('off');
        setError('We could not confirm push for this device. Turn on to try again.');
      }
    })();
    return () => { live = false; };
  }, [memberId]);

  const toggleEmail = (value: boolean) => {
    setEmailError('');
    update.mutate({ data: { emailMessages: value } }, {
      onSuccess: next => qc.setQueryData(getGetMemberNotificationSettingsQueryKey(), next),
      onError: () => setEmailError('Your email choice was not saved. Nothing changed; please try again.'),
    });
  };

  const enable = async () => {
    const key = settings.data?.pushPublicKey;
    if (!key || !memberId) { setError('Notification settings are still loading. Try again in a moment.'); return; }
    setError(''); setDevice('working');
    const current = () => aliveRef.current && memberRef.current === memberId;
    let created: PushSubscription | null = null;
    try {
      const permission = await Notification.requestPermission();
      if (!current()) return;
      if (permission === 'denied') { setDevice('denied'); return; }
      if (permission !== 'granted') { setDevice('off'); setError('Permission was not granted, so nothing was turned on.'); return; }
      const reg = await registerPushWorker();
      if (!current()) return;
      if (!(await setWorkerOwner(memberId))) throw new Error('worker');
      if (!current()) return;
      const existing = await reg.pushManager.getSubscription();
      if (!current()) return;
      created = existing ? null : await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(key) });
      if (!current()) { if (created) await created.unsubscribe().catch(() => undefined); return; }
      const sub = existing ?? created!;
      try {
        await subscribe.mutateAsync({ data: subscriptionBody(sub) });
        if (!current()) return;
      } catch (err) {
        if (created) await created.unsubscribe().catch(() => undefined);
        throw err;
      }
      setDevice('on');
    } catch {
      setDevice(typeof Notification !== 'undefined' && Notification.permission === 'denied' ? 'denied' : 'off');
      setError('Notifications could not be turned on for this device. Nothing was saved; please try again.');
    }
  };

  const disable = async () => {
    setError(''); setDevice('working');
    const startedFor = memberRef.current;
    const current = () => aliveRef.current && memberRef.current === startedFor;
    try {
      const sub = await existingSubscription();
      if (!current()) return;
      if (sub) {
        let serverOk = true;
        try { await unsubscribe.mutateAsync({ data: { endpoint: sub.endpoint } }); } catch { serverOk = false; }
        if (!current()) return;
        const nativeOk = await sub.unsubscribe().catch(() => false);
        if (!nativeOk) { setDevice('on'); setError('This browser did not release the subscription. It is still on; please try again.'); return; }
        if (!serverOk) setError('Turned off on this device. Our server could not confirm removal yet; no alerts will appear here.');
      }
      setDevice('off');
    } catch {
      setDevice('on');
      setError('Notifications could not be turned off. They may still be on; please try again.');
    }
  };

  return <section ref={panelRef} className="notify-panel surface" style={{scrollMarginTop:160}} aria-labelledby="notify-title" data-testid="panel-notifications">
    <div className="form-section-title"><BellRing size={20} /><div><h2 id="notify-title" className="story">Notification settings</h2><p>Alerts cover messages, sales, and wishlist matches. Message text and contact details are never included.</p><Link href="/notifications" className="button-quiet">View all notifications <NotificationCountBadge count={unreadNotifications}/></Link></div></div>
    {settings.isLoading ? <div className="loading-grid" aria-label="Loading notification settings"><div className="skeleton skeleton-wide" /><div className="skeleton" /></div>
      : settings.isError || !settings.data ? <div className="notify-note" role="alert"><p>Your notification settings could not be loaded. Nothing has changed.</p><button type="button" className="button-quiet" data-testid="button-retry-notifications" onClick={() => void settings.refetch()}>Try again</button></div>
      : <>
        <div className="notify-row">
          <Mail size={18} aria-hidden="true" />
          <div className="notify-copy"><h3>New message emails</h3><p>An email when a collector sends you a message.</p></div>
          <label className="notify-switch">
            <input type="checkbox" role="switch" checked={settings.data.emailMessages} disabled={update.isPending} onChange={e => toggleEmail(e.target.checked)} data-testid="switch-email-messages" />
            <span aria-hidden="true" /><span className="sr-only">New message emails</span>
          </label>
        </div>
        {emailError && <p className="notify-warning" role="alert" data-testid="text-email-error"><TriangleAlert size={15} /> {emailError}</p>}
        <div className="notify-row notify-locked">
          <Mail size={18} aria-hidden="true" />
          <div className="notify-copy"><h3>Sale and order emails</h3><p>Always on for sellers. These carry shipping deadlines and payout details you need.</p></div>
          <span className="notify-pill" data-testid="status-transaction-emails">Always on</span>
        </div>
        <div className="notify-row notify-device">
          <Smartphone size={18} aria-hidden="true" />
          <div className="notify-copy"><h3>Push on this device</h3><DeviceCopy state={device} /></div>
          {device === 'on' ? <button type="button" className="button-quiet" onClick={() => void disable()} data-testid="button-disable-push">Turn off</button>
            : device === 'off' ? <button type="button" className="button-gold" onClick={() => void enable()} data-testid="button-enable-push">Turn on</button>
            : device === 'working' || device === 'checking' ? <span className="notify-pill" data-testid="status-push-working"><LoaderCircle size={14} className="animate-spin" /> {device === 'checking' ? 'Checking' : 'Working'}</span>
            : null}
        </div>
        <div className="notify-row">
          <Mail size={18} aria-hidden="true" />
          <div className="notify-copy"><h3>Wishlist matches</h3><p>When an item on your wishlist is approved for sale, we email you a link to its listing. Enable push on this device for an alert too. Private wishlists also receive matches; sellers cannot see who was notified. Remove the item from your wishlist to stop its future match alerts.</p></div>
        </div>
        {error && <p className="notify-warning" role="alert" data-testid="text-push-error"><TriangleAlert size={15} /> {error}</p>}
      </>}
  </section>;
}

function DeviceCopy({ state }: { state: DeviceState }) {
  const text: Record<DeviceState, string> = {
    checking: 'Checking what this browser allows.',
    unsupported: 'This browser does not support web push. Email alerts still work.',
    'needs-home-screen': 'On iPhone and iPad, add this app to your Home Screen first (Share, then Add to Home Screen), open it from there, and return here.',
    denied: 'Notifications are blocked for this site. Allow them in your browser or system settings, then reload this page.',
    off: 'Off. Turn on to get message, sold listing, and wishlist match alerts on this device only.',
    on: 'On for this device. Other collectors who sign in here will not see your alerts.',
    working: 'Waiting for your browser and our server to confirm.',
  };
  return <p data-testid="status-push">{text[state]}</p>;
}
