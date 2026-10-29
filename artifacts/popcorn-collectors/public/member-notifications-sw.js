/* Collector push notifications only. No fetch handler: this worker never caches or serves app files. */
const SCOPE_URL = new URL(self.registration.scope);
const DB = 'collector-push';
const STORE = 'owner';

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function setOwner(memberId) {
  const db = await openDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(memberId ?? null, 'memberId');
    tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
  });
  db.close();
}
async function getOwner() {
  try {
    const db = await openDb();
    const value = await new Promise((resolve, reject) => {
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).get('memberId');
      req.onsuccess = () => resolve(req.result ?? null); req.onerror = () => reject(req.error);
    });
    db.close();
    return typeof value === 'string' ? value : null;
  } catch { return null; }
}

/** Only same-origin paths inside the app scope, limited to orders and conversations. */
function safeTarget(raw) {
  const fallback = new URL('orders', SCOPE_URL).href;
  if (typeof raw !== 'string' || !raw) return fallback;
  let url;
  try { url = new URL(raw, SCOPE_URL); } catch { return fallback; }
  if (url.origin !== SCOPE_URL.origin || !url.pathname.startsWith(SCOPE_URL.pathname)) return fallback;
  const rest = url.pathname.slice(SCOPE_URL.pathname.length);
  if (rest === 'orders' || rest === 'messages' || /^messages\/[A-Za-z0-9_-]+$/.test(rest)) return url.origin + url.pathname;
  return fallback;
}

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

self.addEventListener('message', event => {
  const data = event.data;
  if (!data || data.type !== 'collector-push-owner') return;
  const memberId = typeof data.memberId === 'string' && data.memberId ? data.memberId : null;
  const port = event.ports && event.ports[0];
  event.waitUntil(setOwner(memberId)
    .then(() => port && port.postMessage({ ok: true, memberId }))
    .catch(() => port && port.postMessage({ ok: false })));
});

self.addEventListener('push', event => {
  event.waitUntil((async () => {
    let payload = null;
    try { payload = event.data ? event.data.json() : null; } catch { payload = null; }
    if (!payload || typeof payload.memberId !== 'string') return;
    const owner = await getOwner();
    if (!owner || owner !== payload.memberId) return; // signed-out or different collector on this device
    const icon = new URL('icon-192.png', SCOPE_URL).href;
    await self.registration.showNotification(String(payload.title || 'Popcorn Collectors'), {
      body: String(payload.body || ''),
      tag: typeof payload.tag === 'string' ? payload.tag : undefined,
      renotify: false,
      icon, badge: icon,
      data: { url: safeTarget(payload.url) },
    });
  })());
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const target = safeTarget(event.notification.data && event.notification.data.url);
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of all) {
      if (client.url === target && 'focus' in client) return client.focus();
    }
    for (const client of all) {
      if (new URL(client.url).origin === SCOPE_URL.origin && 'navigate' in client) {
        try { const nav = await client.navigate(target); if (nav) return nav.focus(); } catch { /* fall through */ }
      }
    }
    return self.clients.openWindow(target);
  })());
});
