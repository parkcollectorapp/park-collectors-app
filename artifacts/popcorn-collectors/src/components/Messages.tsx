import { Fragment, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Ban, Flag, LoaderCircle, LockKeyhole, MessageCircle, Search, Send, ShieldCheck, X } from 'lucide-react';
import {
  useSearchChatMembers, useGetChatConversations, useStartChatConversation, useGetChatThread,
  useLoadChatHistory, useSendChatMessage, useMarkChatRead, useSetChatBlock, useReportChatConversation,
  useGetChatReports, useGetMyProfile,
  getSearchChatMembersQueryKey, getGetChatConversationsQueryKey, getGetChatThreadQueryKey,
  getGetChatReportsQueryKey, getGetMyProfileQueryKey,
} from '@workspace/api-client-react';
import type { ChatConversation, ChatMessage, ChatThread } from '@workspace/api-client-react';
import { apiFailure } from '@/components/CollectorProfileGate';
import { FoundingBadge } from '@/components/Membership';
import { blockNotice, catchUpGap, detectGap, type Gap, formatChatTime, initials, makeNonce, mergeMessages, totalUnread } from '@/lib/chat';
import '../messages.css';

const isVisible = () => typeof document === 'undefined' || document.visibilityState === 'visible';
const errText = (e: unknown, fallback: string) => apiFailure(e).data?.error ?? fallback;

/** Total unread for the nav badge. Polls every 3s in the foreground only. */
export function useChatUnread(enabled: boolean) {
  const { data } = useGetChatConversations({ query: {
    queryKey: getGetChatConversationsQueryKey(), enabled, retry: false,
    refetchInterval: q => (q.state.status === 'error' ? false : 3000), refetchIntervalInBackground: false,
  } });
  return totalUnread(data);
}

export function MessageButton({ memberId, memberName, label = 'Message', className = 'small-action', testId }: { memberId: string; memberName?: string; label?: string; className?: string; testId?: string }) {
  const [, setLocation] = useLocation();
  const qc = useQueryClient();
  const { data: me } = useGetMyProfile({ query: { queryKey: getGetMyProfileQueryKey(), retry: false } });
  const start = useStartChatConversation({ mutation: { onError: () => undefined } });
  const [error, setError] = useState('');
  if (!me || me.id === memberId) return null;
  const go = async () => {
    setError('');
    try {
      const c = await start.mutateAsync({ data: { memberId } });
      void qc.invalidateQueries({ queryKey: getGetChatConversationsQueryKey() });
      setLocation(`/messages/${c.id}`);
    } catch (e) { setError(errText(e, 'Could not open this conversation. Please try again.')); }
  };
  return <span className="message-button-wrap">
    <button type="button" className={className} onClick={() => void go()} disabled={start.isPending} data-testid={testId ?? `button-message-${memberId}`} aria-label={memberName ? `${label} ${memberName}` : label}>
      {start.isPending ? <LoaderCircle size={14} className="spin" /> : <MessageCircle size={14} />} {label}
    </button>
    {error && <span className="form-error" role="alert">{error}</span>}
  </span>;
}

function Avatar({ name, small }: { name: string; small?: boolean }) {
  return <div className={`member-avatar ${small ? 'chat-avatar-small' : ''}`} aria-hidden="true">{initials(name)}</div>;
}

export function MessagesPage({ conversationId }: { conversationId?: string }) {
  const { data: me } = useGetMyProfile({ query: { queryKey: getGetMyProfileQueryKey(), retry: false } });
  return <>
    <div className="title-block reveal"><div><div className="eyebrow">COLLECTOR LETTERS</div><h1 className="story">Messages</h1><p className="intro-copy">Private notes between collectors. Only names are shown here; contact details are never shared in Messages.</p></div></div>
    <div className={`chat-layout ${conversationId ? 'chat-has-thread' : ''}`}>
      <aside className="chat-side">
        <MemberDirectory />
        <ConversationList activeId={conversationId} />
        {me?.isAdmin && <ReportsPanel />}
      </aside>
      <section className="chat-main surface">
        {conversationId && me ? <ThreadView key={conversationId} id={conversationId} meId={me.id} /> : <div className="chat-placeholder"><div className="empty-icon"><MessageCircle size={25} /></div><h3 className="story">Choose a conversation</h3><p>Pick a collector from your conversations, or find someone by name to start a new one.</p></div>}
      </section>
    </div>
  </>;
}

function MemberDirectory() {
  const [q, setQ] = useState('');
  const [term, setTerm] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => { clearTimeout(timer.current); timer.current = setTimeout(() => setTerm(q.trim()), 300); return () => clearTimeout(timer.current); }, [q]);
  const params = { q: term || undefined };
  const { data, isLoading, isError, refetch } = useSearchChatMembers(params, { query: { queryKey: getSearchChatMembersQueryKey(params) } });
  return <div className="chat-panel surface">
    <div className="eyebrow">FIND A COLLECTOR</div>
    <label className="search-field chat-search"><Search size={16} /><input value={q} maxLength={100} onChange={e => setQ(e.target.value)} placeholder="Search by name" aria-label="Search collectors by name" data-testid="input-chat-member-search" /></label>
    {isLoading ? <div className="chat-skel" /> : isError ? <p className="form-error">Could not search collectors. <button type="button" className="clear-button" onClick={() => void refetch()}>Try again</button></p>
      : data?.length ? <ul className="chat-directory">{data.slice(0, 8).map(m => <li key={m.id}><Avatar name={m.name} small /><span className="chat-dir-name">{m.name} <FoundingBadge show={m.freeYearMember} compact /></span><MessageButton memberId={m.id} memberName={m.name} /></li>)}</ul>
      : <p className="chat-muted">{term ? 'No collectors match that name.' : 'No other collectors yet.'}</p>}
  </div>;
}

function ConversationList({ activeId }: { activeId?: string }) {
  const { data, isLoading, isError, refetch } = useGetChatConversations({ query: { queryKey: getGetChatConversationsQueryKey(), refetchInterval: 3000, refetchIntervalInBackground: false } });
  return <div className="chat-panel surface">
    <div className="eyebrow">CONVERSATIONS</div>
    {isLoading ? <><div className="chat-skel" /><div className="chat-skel" /></> : isError ? <p className="form-error">Could not load conversations. <button type="button" className="clear-button" onClick={() => void refetch()}>Try again</button></p>
      : data?.length ? <ul className="chat-convos">{data.map(c => <li key={c.id}><Link href={`/messages/${c.id}`} className={`chat-convo ${c.id === activeId ? 'active' : ''}`} data-testid={`link-conversation-${c.id}`} aria-current={c.id === activeId ? 'page' : undefined}>
        <Avatar name={c.member.name} small />
        <span className="chat-convo-main"><strong>{c.member.name}</strong><small>{c.blockedByMe ? 'Blocked by you' : c.blockedByThem ? 'Not accepting messages' : c.lastMessage ?? 'No messages yet'}</small></span>
        <span className="chat-convo-meta"><small>{formatChatTime(c.updatedAt)}</small>{c.unreadCount > 0 && <span className="nav-count" aria-label={`${c.unreadCount} unread`}>{c.unreadCount}</span>}</span>
      </Link></li>)}</ul>
      : <p className="chat-muted">No conversations yet. Start one from a profile, a listing, or the search above.</p>}
  </div>;
}

function ThreadView({ id, meId }: { id: string; meId: string }) {
  const qc = useQueryClient();
  const threadKey = getGetChatThreadQueryKey(id);
  const { data: thread, isLoading, isError, refetch, dataUpdatedAt } = useGetChatThread(id, { query: { queryKey: threadKey, refetchInterval: 2000, refetchIntervalInBackground: false } });
  const history = useLoadChatHistory({ mutation: { onError: () => undefined } });
  const send = useSendChatMessage({ mutation: { onError: () => undefined } });
  const markRead = useMarkChatRead({ mutation: { onError: () => undefined } });
  const markRef = useRef(markRead.mutateAsync); markRef.current = markRead.mutateAsync;
  const [older, setOlder] = useState<ChatMessage[]>([]);
  const [seen, setSeen] = useState<ChatMessage[]>([]);
  const [olderHasMore, setOlderHasMore] = useState<boolean | null>(null);
  const [historyError, setHistoryError] = useState('');
  const [draft, setDraft] = useState('');
  const [sendError, setSendError] = useState('');
  const nonce = useRef(makeNonce());
  const nonceFor = useRef('');
  const lastMarked = useRef(0);
  const bottom = useRef<HTMLDivElement>(null);
  const [dialog, setDialog] = useState<null | 'block' | 'unblock' | 'report'>(null);

  const histRef = useRef(history.mutateAsync); histRef.current = history.mutateAsync;
  const [gap, setGap] = useState<Gap | null>(null);
  const [gapError, setGapError] = useState('');
  const catching = useRef(false);
  const knownLast = useRef(0);
  const [notice, setNotice] = useState('');

  const fillGap = async (g: Gap) => {
    if (catching.current) return;
    catching.current = true; setGapError('');
    try {
      const res = await catchUpGap(g, before => histRef.current({ id, data: { before } }));
      setSeen(prev => mergeMessages(prev, res.messages));
      setGap(res.remaining);
    } catch (e) { setGap(g); setGapError(errText(e, 'Could not load missed messages.')); }
    finally { catching.current = false; }
  };
  const fillRef = useRef(fillGap); fillRef.current = fillGap;

  // Accumulate every polled window; if a fresh window skips past what we had, fetch the middle.
  useEffect(() => {
    if (!thread) return;
    const g = detectGap(knownLast.current, thread.messages, thread.hasMore);
    const fresh = thread.messages;
    if (fresh.length) knownLast.current = Math.max(knownLast.current, fresh[fresh.length - 1].id);
    setSeen(prev => mergeMessages(prev, fresh));
    if (g) { setGap(prev => prev ? { after: prev.after, before: g.before } : g); void fillRef.current(g); }
  }, [dataUpdatedAt, thread]);
  const messages = useMemo(() => mergeMessages(older, seen), [older, seen]);
  const latestId = messages.length ? messages[messages.length - 1].id : 0;
  const gapOpen = gap !== null;
  const hasMore = olderHasMore ?? thread?.hasMore ?? false;

  useEffect(() => { bottom.current?.scrollIntoView?.({ block: 'end' }); }, [latestId]);

  // Read receipts: only when visible, only latest displayed id, patch cache without invalidating.
  useEffect(() => {
    const tryMark = () => {
      if (!latestId || latestId <= lastMarked.current || !isVisible() || gapOpen) return;
      const through = latestId;
      lastMarked.current = through;
      markRef.current({ id, data: { throughId: through } }).then(() => {
        qc.setQueryData<ChatConversation[]>(getGetChatConversationsQueryKey(), old => old?.map(c => c.id === id ? { ...c, unreadCount: 0 } : c));
      }).catch(() => { if (lastMarked.current === through) lastMarked.current = 0; });
    };
    tryMark();
    document.addEventListener('visibilitychange', tryMark);
    return () => document.removeEventListener('visibilitychange', tryMark);
  }, [latestId, id, qc, gapOpen]);

  const loadOlder = async () => {
    const first = messages[0];
    if (!first) return;
    setHistoryError('');
    try {
      const page: ChatThread = await history.mutateAsync({ id, data: { before: first.id } });
      setOlder(prev => mergeMessages(page.messages, prev));
      setOlderHasMore(page.hasMore);
    } catch (e) { setHistoryError(errText(e, 'Could not load earlier messages.')); }
  };

  const conv = thread?.conversation;
  const blocked = Boolean(conv?.blockedByMe || conv?.blockedByThem);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const body = draft.trim();
    if (!body || blocked || send.isPending) return;
    if (nonceFor.current !== body) { nonce.current = makeNonce(); nonceFor.current = body; }
    setSendError('');
    try {
      const msg = await send.mutateAsync({ id, data: { body, clientNonce: nonce.current } });
      setSeen(prev => mergeMessages(prev, [msg]));
      setDraft(''); nonceFor.current = '';
      void qc.invalidateQueries({ queryKey: threadKey });
      void qc.invalidateQueries({ queryKey: getGetChatConversationsQueryKey() });
    } catch (err) { setSendError(errText(err, 'Your message was not sent. Your text is kept so you can try again.')); }
  };

  if (isLoading) return <div className="chat-thread-loading"><div className="chat-skel" /><div className="chat-skel short" /><div className="chat-skel" /></div>;
  if (isError || !thread || !conv) return <div className="chat-placeholder"><ShieldCheck size={26} /><h3 className="story">This conversation could not open</h3><p>It may not exist, or the cabinet is taking a moment.</p><button className="button-quiet" type="button" onClick={() => void refetch()}>Try again</button></div>;

  return <div className="chat-thread">
    <header className="chat-thread-head">
      <Link href="/messages" className="chat-back" aria-label="Back to conversations"><ArrowLeft size={16} /></Link>
      <Avatar name={conv.member.name} small />
      <div className="chat-thread-who"><strong className="story">{conv.member.name}</strong><FoundingBadge show={conv.member.freeYearMember} compact /></div>
      <div className="chat-thread-actions">
        {conv.blockedByMe ? <button type="button" className="small-action" onClick={() => setDialog('unblock')} data-testid="button-unblock">Unblock</button>
          : <button type="button" className="small-action danger-action" onClick={() => setDialog('block')} data-testid="button-block"><Ban size={13} /> Block</button>}
        <button type="button" className="small-action danger-action" onClick={() => setDialog('report')} data-testid="button-report"><Flag size={13} /> Report</button>
      </div>
    </header>
    <div className="chat-scroll" aria-live="polite" data-testid="chat-messages">
      {hasMore && <div className="chat-older"><button type="button" className="button-quiet" onClick={() => void loadOlder()} disabled={history.isPending} data-testid="button-load-older">{history.isPending ? 'Loading…' : 'Load earlier messages'}</button></div>}
      {historyError && <p className="form-error" role="alert">{historyError}</p>}
      {messages.length ? messages.map(m => { const mine = m.senderId === meId; return <Fragment key={m.id}><div className={`chat-bubble-row ${mine ? 'mine' : ''}`}><div className="chat-bubble" data-testid={`message-${m.id}`}><p>{m.body}</p><time dateTime={m.createdAt}>{mine ? 'You' : conv.member.name} · {formatChatTime(m.createdAt)}</time></div></div>
        {gap && m.id === gap.after && <div className="chat-older chat-gap" data-testid="chat-gap"><button type="button" className="button-quiet" disabled={history.isPending} onClick={() => void fillGap(gap)} data-testid="button-load-gap">{history.isPending ? 'Loading…' : 'Load missed messages'}</button>{gapError && <p className="form-error" role="alert">{gapError}</p>}</div>}</Fragment>; })
        : <div className="chat-muted chat-empty-thread">No messages yet. Say hello to {conv.member.name}.</div>}
      <div ref={bottom} />
    </div>
    {notice && <p className="success-message chat-notice" role="status" data-testid="text-chat-notice">{notice} <button type="button" className="clear-button" onClick={() => setNotice('')}>Dismiss</button></p>}
    {blocked && <p className="chat-blocked" role="status" data-testid="text-blocked"><LockKeyhole size={14} /> {blockNotice(conv)}</p>}
    <form className="chat-compose" onSubmit={e => void submit(e)}>
      <textarea className="input-night" rows={2} maxLength={4000} value={draft} disabled={blocked} onChange={e => setDraft(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void submit(e as unknown as FormEvent); } }} placeholder={blocked ? 'Messaging is unavailable' : `Write to ${conv.member.name}`} aria-label="Message" data-testid="input-chat-message" />
      <button className="button-gold" type="submit" disabled={blocked || !draft.trim() || send.isPending} data-testid="button-send">{send.isPending ? <LoaderCircle size={15} className="spin" /> : <Send size={15} />} Send</button>
    </form>
    {sendError && <p className="form-error chat-send-error" role="alert">{sendError}</p>}
    {dialog && <ChatDialog kind={dialog} conv={conv} onClose={() => setDialog(null)} onDone={setNotice} />}
  </div>;
}

function ChatDialog({ kind, conv, onClose, onDone }: { kind: 'block' | 'unblock' | 'report'; conv: ChatConversation; onClose: () => void; onDone: (msg: string) => void }) {
  const qc = useQueryClient();
  const block = useSetChatBlock({ mutation: { onError: () => undefined } });
  const report = useReportChatConversation({ mutation: { onError: () => undefined } });
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const pending = block.isPending || report.isPending;
  const confirm = async () => {
    setError('');
    try {
      if (kind === 'report') {
        if (!reason.trim()) { setError('Please tell the owner what happened.'); return; }
        await report.mutateAsync({ id: conv.id, data: { reason: reason.trim() } });
        const msg = 'Thank you. Your report and this conversation were shared with the owner for review.';
        setDone(msg); onDone(msg);
      } else {
        await block.mutateAsync({ data: { memberId: conv.member.id, blocked: kind === 'block' } });
        const msg = kind === 'block' ? `${conv.member.name} is blocked. Neither of you can send messages now.` : `${conv.member.name} is unblocked. You can message each other again.`;
        setDone(msg); onDone(msg);
      }
      void qc.invalidateQueries({ queryKey: getGetChatThreadQueryKey(conv.id) });
      void qc.invalidateQueries({ queryKey: getGetChatConversationsQueryKey() });
      void qc.invalidateQueries({ queryKey: getGetChatReportsQueryKey() });
    } catch (e) { setError(errText(e, 'That did not go through. Please try again.')); }
  };
  const title = kind === 'report' ? 'Report this conversation' : kind === 'block' ? `Block ${conv.member.name}?` : `Unblock ${conv.member.name}?`;
  return <div className="modal-backdrop" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
    <section className="modal surface" role="dialog" aria-modal="true" aria-labelledby="chat-dialog-title">
      <div className="modal-head"><div><div className="eyebrow">{kind === 'report' ? 'SAFETY' : 'YOUR CONVERSATION'}</div><h2 className="story" id="chat-dialog-title">{title}</h2></div><button className="icon-only" type="button" onClick={onClose} aria-label="Close"><X /></button></div>
      {done ? <><p className="success-message" role="status" data-testid="text-chat-dialog-success">{done}</p><button className="button-gold form-submit" type="button" onClick={onClose}>Done</button></> : <div className="form-stack">
        {kind === 'report' && <><p className="chat-dialog-copy">Reporting shares this whole conversation, including its message history, with the site owner so they can review it. {conv.member.name} is not told who reported.</p><label>What happened?<textarea className="input-night" rows={4} maxLength={1000} value={reason} onChange={e => setReason(e.target.value)} data-testid="input-report-reason" /></label></>}
        {kind === 'block' && <p className="chat-dialog-copy">Neither of you will be able to send messages in this conversation. Earlier messages stay in place. Only you can remove this block.</p>}
        {kind === 'unblock' && <p className="chat-dialog-copy">You will both be able to send messages again.</p>}
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="button-gold form-submit" type="button" disabled={pending} onClick={() => void confirm()} data-testid="button-chat-dialog-confirm">{pending ? 'Working…' : kind === 'report' ? 'Send report to owner' : kind === 'block' ? 'Block collector' : 'Unblock collector'}</button>
      </div>}
    </section>
  </div>;
}

export function ReportsPanel() {
  const { data, isLoading, isError, refetch } = useGetChatReports({ query: { queryKey: getGetChatReportsQueryKey(), retry: false } });
  const [open, setOpen] = useState<number | null>(null);
  return <div className="chat-panel surface" data-testid="panel-chat-reports">
    <div className="eyebrow"><Flag size={12} /> OWNER · REPORTED CONVERSATIONS</div>
    {isLoading ? <div className="chat-skel" /> : isError ? <p className="form-error">Could not load reports. <button type="button" className="clear-button" onClick={() => void refetch()}>Try again</button></p>
      : data?.length ? <ul className="chat-reports">{data.map(r => <li key={r.id}>
        <button type="button" className="chat-report-head" onClick={() => setOpen(open === r.id ? null : r.id)} aria-expanded={open === r.id}><strong>{r.memberOneName} and {r.memberTwoName}</strong><small>Reported by {r.reporterName} · {formatChatTime(r.createdAt)}</small></button>
        {open === r.id && <div className="chat-report-body"><p className="chat-report-reason">{r.reason}</p>{r.messages.length ? r.messages.map(m => <p key={m.id} className="chat-report-msg"><strong>{m.senderName ?? 'Collector'}</strong> <time>{formatChatTime(m.createdAt)}</time> {m.body}</p>) : <p className="chat-muted">No messages in this conversation.</p>}</div>}
      </li>)}</ul> : <p className="chat-muted">No reports. All quiet in the cabinet.</p>}
  </div>;
}
