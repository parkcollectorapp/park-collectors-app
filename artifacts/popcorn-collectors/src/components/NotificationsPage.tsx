import { useEffect, useState } from 'react';
import { Link, useLocation } from 'wouter';
import { AlertTriangle, Bell, ChevronLeft, ChevronRight, Inbox, RefreshCw, Settings } from 'lucide-react';
import { getGetMemberNotificationInboxQueryKey, useGetMemberNotificationInbox } from '@workspace/api-client-react';
import type { MemberInboxNotification } from '@workspace/api-client-react';
import './notifications-page.css';
import { useNotificationReadActions, useNotificationUnread } from '../lib/notificationReadState';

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

function Entry({ n, markRead, pending }: { n: MemberInboxNotification; markRead: (id: string, href?: string) => Promise<void>; pending: boolean }) {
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
  return <li className={`np-item ${n.readAt ? 'np-read' : 'np-unread'}`} data-testid={`card-notification-${n.id}`}>
    <span className="np-read-status">{n.readAt ? 'Read' : 'Unread'}</span>
    {href
      ? <Link href={href} className="np-link" data-testid={`link-notification-${n.id}`} onClick={event => {
        // Keep modified clicks' normal browser behavior; a standalone Mark read
        // control is always available. Normal opens persist before navigating.
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        if (!pending) void markRead(n.id, href);
      }}>{inner}</Link>
      : <div className="np-link np-nolink">{inner}<span className="sr-only">Link unavailable</span></div>}
    {!n.readAt && <button type="button" className="button-quiet np-mark" disabled={pending}
      aria-label={`Mark ${n.title} read`} onClick={() => void markRead(n.id)}>Mark read</button>}
  </li>;
}

export function NotificationsPage({ memberId }: { memberId?: string }) {
  const [, navigate] = useLocation();
  const actions = useNotificationReadActions(memberId);
  const unread = useNotificationUnread(memberId);
  const [saveError, setSaveError] = useState('');
  const [page, setPage] = useState(0);
  const [box, setBox] = useState<'unread' | 'read'>('unread');
  const params = { offset: page * NOTIFICATIONS_PAGE_SIZE, status: box };
  const { data, isLoading, isError, refetch, isFetching } = useGetMemberNotificationInbox(params, {
    query: { queryKey: [...getGetMemberNotificationInboxQueryKey(params), memberId], enabled: !!memberId, refetchInterval: 15000 },
  });
  const total = data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / NOTIFICATIONS_PAGE_SIZE));
  useEffect(() => {
    if (data && !isFetching && page >= pages) setPage(pages - 1);
  }, [data, isFetching, page, pages]);
  async function markRead(id: string, href?: string) {
    setSaveError('');
    try {
      if (!data?.items.find(n => n.id === id)?.readAt) await actions.markRead(id);
      if (href) navigate(href);
    } catch { setSaveError('Read status could not be saved. Please try again. Your alert history has not been deleted.'); }
  }
  async function markAllRead() {
    setSaveError('');
    try { await actions.markAllRead(); }
    catch { setSaveError('Read status could not be saved. Please try again. Your alert history has not been deleted.'); }
  }

  return <section className="np" aria-label="Notifications" data-testid="page-notifications">
    <header className="np-head">
      <div>
        <div className="eyebrow">PRIVATE TO YOU</div>
        <h1 className="story" id="np-title">Notifications</h1>
        <p className="np-sub">Opened notifications move to the Read box, never deleted.{unread !== undefined && <> {unread} unread.</>}</p>
      </div>
      <div className="np-controls">
        {box === 'unread' && <button type="button" className="button-quiet np-btn" onClick={() => void markAllRead()}
          disabled={!memberId || actions.pending || !total} data-testid="button-mark-all-read">Mark all read</button>}
        <button type="button" className="button-quiet np-btn" onClick={() => void refetch()} disabled={!memberId || isFetching} data-testid="button-refresh-notifications">
          <RefreshCw size={14} className={isFetching ? 'np-spin' : ''} aria-hidden="true" /> Refresh
        </button>
        <Link href="/account?section=notifications" className="button-quiet np-btn" data-testid="link-notification-settings">
          <Settings size={14} aria-hidden="true" /> Notification settings
        </Link>
      </div>
    </header>
    <div className="np-controls" role="group" aria-label="Notification boxes">
      <button type="button" className="button-quiet np-btn" aria-pressed={box === 'unread'} onClick={() => { setBox('unread'); setPage(0); setSaveError(''); }}>Inbox{unread !== undefined ? ` (${unread})` : ''}</button>
      <button type="button" className="button-quiet np-btn" aria-pressed={box === 'read'} onClick={() => { setBox('read'); setPage(0); setSaveError(''); }}>Read box</button>
    </div>
    {saveError && <p role="alert" className="np-alert">{saveError}</p>}

    <section className="np-panel surface" aria-labelledby="np-list-title">
      <h2 id="np-list-title" className="sr-only">{box === 'unread' ? 'Unread notifications' : 'Read notifications'}</h2>
      {!memberId || isLoading
        ? <div className="np-skeleton" aria-label="Loading notifications" data-testid="loading-notifications"><div className="skeleton" /><div className="skeleton" /><div className="skeleton" /></div>
        : isError || !data
          ? <div className="np-alert" role="alert" data-testid="error-notifications"><AlertTriangle size={16} aria-hidden="true" /><div><strong>Your notifications could not be loaded.</strong><p>Nothing was changed.</p><button type="button" className="button-quiet" onClick={() => void refetch()} data-testid="button-retry-notifications">Try again</button></div></div>
          : data.items.length === 0
            ? <div className="np-empty" data-testid="empty-notifications"><Inbox size={28} aria-hidden="true" /><strong>{page > 0 ? 'No older notifications.' : box === 'read' ? 'No read notifications yet.' : 'You’re all caught up.'}</strong><p>{box === 'read' ? 'Notifications you open or mark read are saved here.' : 'New alerts appear here. Opened alerts are saved in your Read box.'}</p>{page > 0 && <button type="button" className="button-quiet" onClick={() => setPage(0)} data-testid="button-first-page">Back to newest</button>}</div>
            : <ul className="np-list" aria-label="Notifications, newest first">{data.items.map(n => <Entry key={n.id} n={n} markRead={markRead} pending={actions.pending} />)}</ul>}
      {data && total > NOTIFICATIONS_PAGE_SIZE && <nav className="np-pager" aria-label="Notification pages">
        <button type="button" className="button-quiet" disabled={page === 0 || isFetching} onClick={() => setPage(p => p - 1)} data-testid="button-newer-page"><ChevronLeft size={14} aria-hidden="true" /> Newer</button>
        <span data-testid="text-page">Page {page + 1} of {pages}</span>
        <button type="button" className="button-quiet" disabled={page + 1 >= pages || isFetching} onClick={() => setPage(p => p + 1)} data-testid="button-older-page">Older <ChevronRight size={14} aria-hidden="true" /></button>
      </nav>}
    </section>
  </section>;
}
