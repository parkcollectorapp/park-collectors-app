const base = import.meta.env.BASE_URL.endsWith('/') ? import.meta.env.BASE_URL : `${import.meta.env.BASE_URL}/`;
export const pushWorkerUrl = `${base}member-notifications-sw.js`;
export const pushScope = base;

export type PushSupport = 'supported' | 'unsupported' | 'needs-home-screen';

export function isIos(nav: Navigator = navigator) {
  return /iPad|iPhone|iPod/.test(nav.userAgent) || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1);
}
export function isStandalone(win: Window = window) {
  return Boolean(win.matchMedia?.('(display-mode: standalone)').matches || (win.navigator as Navigator & { standalone?: boolean }).standalone);
}
export function pushSupport(win: Window = window): PushSupport {
  const ok = 'serviceWorker' in win.navigator && 'PushManager' in win && 'Notification' in win;
  if (isIos(win.navigator) && !isStandalone(win)) return 'needs-home-screen';
  return ok ? 'supported' : 'unsupported';
}

export function urlBase64ToUint8Array(value: string) {
  const padded = (value + '='.repeat((4 - (value.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(padded);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
  return out;
}

export function subscriptionBody(sub: PushSubscription) {
  const json = sub.toJSON();
  const p256dh = json.keys?.p256dh; const auth = json.keys?.auth;
  if (!json.endpoint || !p256dh || !auth) throw new Error('This browser returned an incomplete push subscription.');
  return { endpoint: json.endpoint, keys: { p256dh, auth } };
}

/** Existing registration only; never registers or prompts. */
export async function existingRegistration() {
  if (!('serviceWorker' in navigator)) return undefined;
  return navigator.serviceWorker.getRegistration(pushScope);
}
export async function registerPushWorker() {
  await navigator.serviceWorker.register(pushWorkerUrl, { scope: pushScope });
  return navigator.serviceWorker.ready;
}
export async function existingSubscription() {
  const reg = await existingRegistration();
  return reg ? reg.pushManager.getSubscription() : null;
}

/** Tells the worker which collector owns this device. Resolves true once the worker acknowledges persistence. */
export async function setWorkerOwner(memberId: string | null, timeoutMs = 3000): Promise<boolean> {
  const reg = await existingRegistration();
  const worker = reg?.active ?? reg?.waiting ?? reg?.installing;
  if (!worker) return false;
  return new Promise(resolve => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => resolve(false), timeoutMs);
    channel.port1.onmessage = event => { clearTimeout(timer); resolve(Boolean(event.data?.ok)); };
    worker.postMessage({ type: 'collector-push-owner', memberId }, [channel.port2]);
  });
}
