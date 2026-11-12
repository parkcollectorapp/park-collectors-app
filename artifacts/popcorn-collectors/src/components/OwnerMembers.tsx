import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useClerk, useUser } from '@clerk/react';
import { CircleUserRound, Copy, KeyRound, LockKeyhole, Mail, Search, ShieldCheck, X } from 'lucide-react';
import {
  getGetAdminStatsQueryKey, getGetMemberQueryKey, getGetMembersQueryKey, getGetMemberSignInHelpQueryKey,
  getGetMyProfileQueryKey, getGetOwnerMembersQueryKey, useGetMemberSignInHelp, useGetOwnerMembers, useUpdateOwnerMember,
  type OwnerMember,
  useSyncMySignInEmail,
} from '@workspace/api-client-react';
import './owner-members.css';

type MemberTypeValue = 'Collector' | 'Admirer' | 'Disney Shopper' | '';
const TYPES: Exclude<MemberTypeValue, ''>[] = ['Collector', 'Disney Shopper'];
export const typeLabel = (t: string | null | undefined) => t === 'Disney Shopper' ? 'Shopper/Reseller' : (t || 'No type');

export function appLink(path: string) {
  const base = (import.meta.env.BASE_URL || '/').replace(/\/?$/, '/');
  return `${window.location.origin}${base}${path.replace(/^\//, '')}`;
}

function statusOf(err: unknown) { return (err as { status?: number } | null)?.status; }
function serverMessage(err: unknown) {
  const data = (err as { data?: { error?: string } } | null)?.data;
  return typeof data?.error === 'string' ? data.error : '';
}

export function OwnerMembers({ ownerId }: { ownerId?: string }) {
  const [query, setQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [helpId, setHelpId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const { data, isLoading, isError, refetch } = useGetOwnerMembers({
    query: { queryKey: [...getGetOwnerMembersQueryKey(), ownerId ?? 'owner'], enabled: !!ownerId, refetchInterval: 60_000, refetchIntervalInBackground: false, staleTime: 20_000 },
  });
  const members = useMemo(() => data ?? [], [data]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return members;
    return members.filter(m => [m.name, m.email, m.phone, m.memberType ?? '', typeLabel(m.memberType)].some(v => v.toLowerCase().includes(q)));
  }, [members, query]);
  const editing = members.find(m => m.id === editingId) ?? null;
  const helping = members.find(m => m.id === helpId) ?? null;

  return <section className="admin-members owner-members" aria-labelledby="owner-members-title">
    <div className="title-block"><div><span className="eyebrow">TRUSTED ROSTER</span><h1 id="owner-members-title" className="story">Collector roster</h1><p className="intro-copy">Search every member, correct profile details, and pause or restore app access. Owner access is granted by the server only.</p></div></div>
    <label className="search-field owner-members-search"><Search size={16} aria-hidden="true" /><span className="sr-only">Search members</span><input data-testid="input-search-members" type="search" placeholder="Search by name, email, phone, or type" value={query} onChange={e => setQuery(e.target.value)} /></label>
    {notice && <p className="success-message" role="status" data-testid="status-owner-members">{notice}</p>}
    {isLoading ? <div className="loading-grid" aria-label="Loading members"><div className="skeleton skeleton-wide" /><div className="skeleton skeleton-wide" /><div className="skeleton skeleton-wide" /></div>
      : isError ? <div className="empty-panel" role="alert"><h3 className="story">The roster did not load</h3><p>The server did not return member accounts.</p><button className="button-quiet" onClick={() => void refetch()} data-testid="button-retry-members">Try again</button></div>
      : !shown.length ? <div className="empty-panel"><CircleUserRound size={28} /><h3 className="story">{members.length ? 'No matching members' : 'No member records yet'}</h3><p>{members.length ? 'Try a different name, email, or phone number.' : 'New accounts will appear here when the server has them.'}</p></div>
      : <ul className="om-list" data-testid="list-owner-members">{shown.map(m => {
        const isProtected = m.isAdmin || m.id === ownerId;
        return <li key={m.id} className={`om-row surface${m.suspended ? ' om-suspended' : ''}`} data-testid={`row-member-${m.id}`}>
          <div className="om-ident"><span className="member-avatar" aria-hidden="true">{m.name.slice(0, 1).toUpperCase() || '?'}</span><div><strong>{m.name}</strong><span>{m.email}</span></div></div>
          <span className="om-meta">{m.phone || 'No phone'}</span>
          <span className="om-meta">{typeLabel(m.memberType)} · Joined {new Date(m.joinedAt).toLocaleDateString()}</span>
          <span className="om-badges">
            {isProtected && <span className="om-badge om-badge-gold" data-testid={`status-protected-${m.id}`}><ShieldCheck size={12} /> {m.isAdmin ? 'Owner' : 'You'}</span>}
            {m.suspended ? <span className="om-badge om-badge-red" data-testid={`status-suspended-${m.id}`}>Suspended</span> : <span className="om-badge">Active</span>}
          </span>
          <span className="om-actions">
            <button className="small-action" onClick={() => { setNotice(''); setEditingId(m.id); }} data-testid={`button-edit-member-${m.id}`} aria-label={`Manage ${m.name}`}>Manage</button>
            <button className="small-action" onClick={() => setHelpId(m.id)} data-testid={`button-signin-help-${m.id}`} aria-label={`Sign-in assistance for ${m.name}`}><KeyRound size={12} /> Sign-in help</button>
          </span>
        </li>;
      })}</ul>}
    {editing && <MemberEditor key={editing.id} member={editing} ownerId={ownerId} onClose={() => setEditingId(null)} onSaved={msg => { setNotice(msg); setEditingId(null); }} reload={() => refetch()} />}
    {helping && <SignInHelp member={helping} onClose={() => setHelpId(null)} />}
  </section>;
}

function MemberEditor({ member, ownerId, onClose, onSaved, reload }: { member: OwnerMember; ownerId?: string; onClose: () => void; onSaved: (msg: string) => void; reload: () => Promise<unknown> }) {
  const qc = useQueryClient();
  const update = useUpdateOwnerMember();
  const isProtected = member.isAdmin || member.id === ownerId;
  const initial = (m: OwnerMember) => ({ name: m.name, phone: m.phone, memberType: (m.memberType ?? '') as MemberTypeValue, suspended: m.suspended, suspensionReason: m.suspensionReason, version: m.version });
  const [draft, setDraft] = useState(() => initial(member));
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const staleOnServer = member.version !== draft.version;
  const suspending = draft.suspended && !member.suspended;

  const [awaitingLatest, setAwaitingLatest] = useState(false);
  const adoptLatest = () => { setDraft(initial(member)); setConflict(false); setError(''); };
  const loadLatest = async () => { setAwaitingLatest(true); setConfirming(false); await reload(); };
  useEffect(() => {
    if (awaitingLatest && member.version !== draft.version) { setAwaitingLatest(false); setDraft(initial(member)); setConflict(false); setError('Latest record loaded. Review it and reapply your changes.'); }
  }, [awaitingLatest, member, draft.version]);

  const send = () => {
    setError('');
    update.mutate({ id: member.id, data: { name: draft.name.trim(), phone: draft.phone.trim(), memberType: draft.memberType || null, suspended: draft.suspended, suspensionReason: draft.suspended ? draft.suspensionReason.trim() : '', version: draft.version } }, {
      onSuccess: saved => {
        qc.setQueryData<OwnerMember[]>([...getGetOwnerMembersQueryKey(), ownerId ?? 'owner'], old => old?.map(m => m.id === saved.id ? saved : m));
        void qc.invalidateQueries({ queryKey: getGetOwnerMembersQueryKey() });
        void qc.invalidateQueries({ queryKey: getGetAdminStatsQueryKey() });
        void qc.invalidateQueries({ queryKey: getGetMembersQueryKey() });
        void qc.invalidateQueries({ queryKey: getGetMemberQueryKey(member.id) });
        void qc.invalidateQueries({ queryKey: getGetMyProfileQueryKey() });
        onSaved(`Saved changes for ${saved.name}.${saved.suspended !== member.suspended ? (saved.suspended ? ' App access is suspended.' : ' App access is restored.') : ''}`);
      },
      onError: err => {
        setConfirming(false);
        if (statusOf(err) === 409) { setConflict(true); setError('Someone saved this member after you opened it. Load the latest record before saving again; your edits were not applied.'); return; }
        if (statusOf(err) === 403) { setError(serverMessage(err) || 'The server protects this account; it cannot be suspended or changed this way.'); return; }
        setError(serverMessage(err) || 'We could not save this member. Check the details and try again.');
      },
    });
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!draft.name.trim()) { setError('Name is required.'); return; }
    if (draft.suspended && !draft.suspensionReason.trim()) { setError('Add a reason before suspending this member.'); return; }
    if (suspending) { setConfirming(true); return; }
    send();
  };

  return <div className="modal-backdrop" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget && !update.isPending) onClose(); }}>
    <div className="modal surface om-modal" role="dialog" aria-modal="true" aria-labelledby="om-edit-title" data-testid="dialog-edit-member">
      <div className="modal-head"><div><span className="eyebrow">MEMBER ACCOUNT</span><h2 id="om-edit-title" className="story">{member.name}</h2><p className="om-sub">{member.email}</p></div><button className="icon-only" onClick={onClose} disabled={update.isPending} aria-label="Close" data-testid="button-close-editor"><X size={18} /></button></div>
      {staleOnServer && !conflict && <p className="om-callout" role="status">This member changed on the server while you were editing. <button type="button" className="clear-button" onClick={adoptLatest} data-testid="button-use-latest">Discard my edits and use latest</button></p>}
      {confirming ? <div className="om-confirm" role="alertdialog" aria-labelledby="om-confirm-title" data-testid="confirm-suspension">
        <h3 id="om-confirm-title" className="story">Suspend {member.name}?</h3>
        <p>Suspending blocks this member from accessing member features, including in an existing signed-in session, until you restore access.</p>
        <p>It does not delete their collection, wishlist, or listings history, and it does not refund or cancel any existing orders. Handle open orders separately.</p>
        <p className="om-reason">Reason: {draft.suspensionReason.trim()}</p>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="om-btns"><button type="button" className="button-quiet" onClick={() => setConfirming(false)} data-testid="button-cancel-suspend">Go back</button><button type="button" className="button-gold om-danger" disabled={update.isPending} onClick={send} data-testid="button-confirm-suspend">{update.isPending ? 'Suspending…' : 'Suspend access'}</button></div>
      </div>
      : <form className="form-stack" onSubmit={submit}>
        <label>Display name<input className="input-night" required maxLength={120} value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} data-testid="input-member-name" /></label>
        <label>Phone number<input className="input-night" maxLength={40} value={draft.phone} onChange={e => setDraft({ ...draft, phone: e.target.value })} data-testid="input-member-phone" /></label>
        <label>Member type<select className="input-night" value={draft.memberType} onChange={e => setDraft({ ...draft, memberType: e.target.value as MemberTypeValue })} data-testid="select-member-type"><option value="">Not set</option>{draft.memberType === 'Admirer' && <option value="Admirer" disabled>Admirer (previous selection)</option>}{TYPES.map(t => <option key={t} value={t}>{typeLabel(t)}</option>)}</select><small>Members choose their own type in Account settings. Member type never grants admin access.</small></label>
        <p className="privacy-reminder"><LockKeyhole size={14} /> Email changes are made by the member under Account, Sign-in &amp; security, where the new address is verified.</p>
        <div className="gold-line" />
        {isProtected ? <p className="om-callout" data-testid="text-protected-account"><ShieldCheck size={14} /> {member.id === ownerId ? 'This is your own account.' : 'This is an owner account.'} Protected accounts cannot be suspended.</p>
          : <fieldset className="om-access"><legend>App access</legend>
            <label className="confirm-check"><input type="checkbox" checked={draft.suspended} onChange={e => setDraft({ ...draft, suspended: e.target.checked })} data-testid="checkbox-suspended" /> {member.suspended ? 'Keep suspended (uncheck to restore access)' : 'Suspend this member'}</label>
            {draft.suspended && <label>Reason for suspension (required)<textarea className="input-night" rows={3} maxLength={500} required value={draft.suspensionReason} onChange={e => setDraft({ ...draft, suspensionReason: e.target.value })} data-testid="input-suspension-reason" /></label>}
          </fieldset>}
        {error && <p className="form-error" role="alert" data-testid="text-editor-error">{error}</p>}
        {conflict && <button type="button" className="button-quiet" onClick={() => void loadLatest()} data-testid="button-reload-latest">Reload latest record</button>}
        <button className="button-gold form-submit" disabled={update.isPending || conflict} data-testid="button-save-member">{update.isPending ? 'Saving…' : suspending ? 'Review suspension' : 'Save member'}</button>
      </form>}
    </div>
  </div>;
}

function SignInHelp({ member, onClose }: { member: OwnerMember; onClose: () => void }) {
  const { data, isLoading, isError, error, refetch } = useGetMemberSignInHelp(member.id, { query: { queryKey: getGetMemberSignInHelpQueryKey(member.id), staleTime: 0, gcTime: 0, retry: false } });
  const [copied, setCopied] = useState('');
  const signIn = appLink('sign-in');
  const account = appLink('account');
  const message = data ? `Hi ${member.name},\n\n${data.instructions}\n\nSign in: ${signIn}\nIf you forgot your password, choose "Forgot password" on the sign-in page${data.passwordEnabled ? '' : ' or continue with the provider you signed up with'}.\nTo change your email: ${account} then Sign-in & security.\n\nThe Park Collectors` : '';
  const copy = async () => {
    try { await navigator.clipboard.writeText(message); setCopied('Instructions copied.'); }
    catch { setCopied('Copy is not available here. Select the text and copy it manually.'); }
  };
  const mailto = data ? `mailto:${encodeURIComponent(data.email)}?subject=${encodeURIComponent('Signing in to The Park Collectors')}&body=${encodeURIComponent(message)}` : '';
  return <div className="modal-backdrop" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
    <div className="modal surface om-modal" role="dialog" aria-modal="true" aria-labelledby="om-help-title" data-testid="dialog-signin-help">
      <div className="modal-head"><div><span className="eyebrow">SIGN-IN ASSISTANCE</span><h2 id="om-help-title" className="story">{member.name}</h2></div><button className="icon-only" onClick={onClose} aria-label="Close" data-testid="button-close-help"><X size={18} /></button></div>
      <p className="om-sub">Assistance only. Nothing is sent and no password reset is triggered. Share these steps so the member can recover access themselves.</p>
      {isLoading ? <div className="skeleton skeleton-wide" aria-label="Loading sign-in details" />
        : isError || !data ? <div role="alert"><p className="form-error" data-testid="text-help-error">{serverMessage(error) || 'Could not look up this member’s verified sign-in email.'}</p><button className="small-action" onClick={() => void refetch()} data-testid="button-retry-help">Try again</button></div>
        : <>
          <dl className="om-facts"><div><dt>Verified sign-in email</dt><dd data-testid="text-help-email">{data.email}</dd></div><div><dt>Password sign-in</dt><dd data-testid="text-help-password">{data.passwordEnabled ? 'Enabled' : 'Not set (social sign-in)'}</dd></div></dl>
          <textarea className="input-night om-message" readOnly rows={9} value={message} aria-label="Instructions to share" data-testid="text-help-message" />
          <div className="om-btns">
            <button className="button-quiet" onClick={() => void copy()} data-testid="button-copy-instructions"><Copy size={14} /> Copy instructions</button>
            <a className="button-gold" href={mailto} data-testid="link-mailto-draft"><Mail size={14} /> Open email draft</a>
          </div>
          {copied && <p className="success-message" role="status" data-testid="status-copy">{copied}</p>}
          <p className="privacy-reminder"><a className="text-link" href={signIn} target="_blank" rel="noreferrer">Sign-in page</a> · <a className="text-link" href={account} target="_blank" rel="noreferrer">Account page</a></p>
        </>}
    </div>
  </div>;
}

export function AccountSecurity() {
  const clerk = useClerk();
  const { user } = useUser();
  const qc = useQueryClient();
  const sync = useSyncMySignInEmail();
  const [syncedEmail, setSyncedEmail] = useState('');
  const [error, setError] = useState('');
  const primaryEmail = user?.primaryEmailAddress;
  const email = primaryEmail?.verification?.status === 'verified' ? primaryEmail.emailAddress : '';
  const synchronize = () => sync.mutate(undefined, {
    onSuccess: result => {
      setSyncedEmail(result.email);
      setError('');
      void qc.invalidateQueries({ queryKey: getGetMyProfileQueryKey() });
      void qc.invalidateQueries({ queryKey: getGetMembersQueryKey() });
      void qc.invalidateQueries({ queryKey: getGetOwnerMembersQueryKey() });
      void qc.invalidateQueries({ queryKey: getGetAdminStatsQueryKey() });
    },
    onError: err => setError(serverMessage(err) || 'Your verified email could not be synchronized. Try again.'),
  });
  useEffect(() => {
    if (email && email !== syncedEmail && !sync.isPending && !sync.isError) synchronize();
  }, [email, syncedEmail, sync.isPending, sync.isError]);
  const open = () => { setError(''); try { clerk.openUserProfile(); } catch { setError('Sign-in settings could not open. Refresh and try again.'); } };
  return <section className="account-form surface om-security" aria-labelledby="om-sec-title">
    <div className="form-section-title"><KeyRound size={20} /><div><h2 id="om-sec-title" className="story">Sign-in &amp; security</h2><p>Change or verify your email, set or change your password, and connect sign-in providers.</p></div></div>
    <p className="privacy-reminder"><LockKeyhole size={14} /> New email addresses must be verified before they can be used. Forgot your password? Sign out and choose Forgot password on the sign-in page.</p>
    {error && <p className="form-error" role="alert">{error}</p>}
    {sync.isError && <button type="button" className="button-quiet" onClick={synchronize}>Retry email sync</button>}
    <button type="button" className="button-quiet" onClick={open} data-testid="button-open-security">Manage email &amp; password</button>
  </section>;
}
