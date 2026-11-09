import { useState } from 'react';
import { Link } from 'wouter';
import { AlertTriangle, Bell, ChevronLeft, ChevronRight, Inbox, RefreshCw, Settings } from 'lucide-react';
import { getGetMemberNotificationInboxQueryKey, useGetMemberNotificationInbox } from '@workspace/api-client-react';
import type { MemberInboxNotification } from '@workspace/api-client-react';
import './notifications-page.css';

export const NOTIFICATIONS_PAGE_SIZE = 30;

/** Only same-origin app paths: must start with a single "/" and contain no scheme, backslash, or control chars. */
export function safeInternalPath(url: string): string | null {
  if (typeof url !== 'string' || !url.startsWith('/') || url.startsWith('//') || url.includes('\\')) return null;
  if (/[\u0000-\u001f\u007f]/.test(url)) return null;
  try {
    const u = new URL(url, 'https://park.invalid');
    if (u.origin !== 'https://park.invalid') return null;
    return u.pathname + u.search + u.hash;
  } catch { return null; }
}

function fmtDate(d: string) {
  const t = new Date(d);
  return isNaN(t.getTime()) ? null : t.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

function Entry({ n }: { n: MemberInboxNotification }) {
  const href = safeInternalPath(n.url);
  const when = fmtDate(n.createdAt);
  const inner = <>
    <span className="np-icon" aria-hidden="true"><Bell size={16} /></span>
    <span className="np-copy">
      <span className="np-title" data-testid={`text-notification-title-${n.id}`}>{n.title}</span>
      {n.body && <span className="np-body">{n.body}</span>}
      {when && <time className="np-time" dateTime={n.createdAt} data-testid={`text-notification-date-${n.id}`}>{when}</time>}
    </span>
    {href && <ChevronRight className="np-chev" size={16} aria-hidden="true" />}
  </>;
  return <li className="np-item" data-testid={`card-notification-${n.id}`}>
    {href
      ? <Link href={href} className="np-link" data-testid={`link-notification-${n.id}`}>{inner}</Link>
      : <div className="np-link np-nolink">{inner}<span className="sr-only">Link unavailable</span></div>}
  </li>;
}

export function NotificationsPage({ memberId }: { memberId?: string }) {
  const [page, setPage] = useState(0);
  const params = { offset: page * NOTIFICATIONS_PAGE_SIZE };
  const { data, isLoading, isError, refetch, isFetching } = useGetMemberNotificationInbox(params, {
    query: { queryKey: [...getGetMemberNotificationInboxQueryKey(params), memberId], enabled: !!memberId, refetchInterval: 15000 },
  });
  const total = data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / NOTIFICATIONS_PAGE_SIZE));

  return <section className="np" aria-label="Notifications" data-testid="page-notifications">
    <header className="np-head">
      <div>
        <div className="eyebrow">PRIVATE TO YOU</div>
        <h1 className="story" id="np-title">Notifications</h1>
        <p className="np-sub">Alerts saved to your account, newest first.</p>
      </div>
      <div className="np-controls">
        <button type="button" className="button-quiet np-btn" onClick={() => void refetch()} disabled={!memberId || isFetching} data-testid="button-refresh-notifications">
          <RefreshCw size={14} className={isFetching ? 'np-spin' : ''} aria-hidden="true" /> Refresh
        </button>
        <Link href="/account?section=notifications" className="button-quiet np-btn" data-testid="link-notification-settings">
          <Settings size={14} aria-hidden="true" /> Notification settings
        </Link>
      </div>
    </header>

    <section className="np-panel surface" aria-labelledby="np-list-title">
      <h2 id="np-list-title" className="sr-only">Saved alerts</h2>
      {!memberId || isLoading
        ? <div className="np-skeleton" aria-label="Loading notifications" data-testid="loading-notifications"><div className="skeleton" /><div className="skeleton" /><div className="skeleton" /></div>
        : isError || !data
          ? <div className="np-alert" role="alert" data-testid="error-notifications"><AlertTriangle size={16} aria-hidden="true" /><div><strong>Your notifications could not be loaded.</strong><p>Nothing was changed.</p><button type="button" className="button-quiet" onClick={() => void refetch()} data-testid="button-retry-notifications">Try again</button></div></div>
          : data.items.length === 0
            ? <div className="np-empty" data-testid="empty-notifications"><Inbox size={28} aria-hidden="true" /><strong>{page === 0 ? 'No notifications yet.' : 'No older notifications.'}</strong><p>Message, sale, and wishlist match alerts will collect here.</p>{page > 0 && <button type="button" className="button-quiet" onClick={() => setPage(0)} data-testid="button-first-page">Back to newest</button>}</div>
            : <ul className="np-list" aria-label="Notifications, newest first">{data.items.map(n => <Entry key={n.id} n={n} />)}</ul>}
      {data && total > NOTIFICATIONS_PAGE_SIZE && <nav className="np-pager" aria-label="Notification pages">
        <button type="button" className="button-quiet" disabled={page === 0 || isFetching} onClick={() => setPage(p => p - 1)} data-testid="button-newer-page"><ChevronLeft size={14} aria-hidden="true" /> Newer</button>
        <span data-testid="text-page">Page {page + 1} of {pages}</span>
        <button type="button" className="button-quiet" disabled={page + 1 >= pages || isFetching} onClick={() => setPage(p => p + 1)} data-testid="button-older-page">Older <ChevronRight size={14} aria-hidden="true" /></button>
      </nav>}
    </section>
  </section>;
}
