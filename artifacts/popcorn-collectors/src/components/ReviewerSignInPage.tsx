import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useClerk, useSignIn, useUser } from '@clerk/react';
import { Link, useLocation } from 'wouter';
import { KeyRound, LoaderCircle, LogOut, ShieldCheck } from 'lucide-react';
import { useCreateReviewerSession } from '@workspace/api-client-react';
import { useDocumentMeta } from '@/hooks/use-document-meta';
import './reviewer-sign-in.css';

const basePath = import.meta.env.BASE_URL.replace(/\/$/, '');
const GENERIC_FAIL = 'Sign-in could not be completed for the review account. Please try again, or contact the app owner.';

export function reviewerErrorMessage(err: unknown): string {
  const e = err as { status?: unknown; data?: unknown } | null;
  const status = typeof e?.status === 'number' ? e.status : 0;
  const data = e?.data as { error?: unknown } | null | undefined;
  const raw = data && typeof data.error === 'string' ? data.error.trim().slice(0, 240) : '';
  const fallback: Record<number, string> = {
    400: 'Check the email and review password format, then try again.',
    401: 'That email and review password did not match the designated review account.',
    403: 'Review sign-in is not available for this account.',
    409: 'You are already signed in. Sign out first to use the review account.',
    429: 'Too many attempts. Wait a few minutes before trying again.',
    503: 'Review sign-in is temporarily unavailable. Please try again later.',
  };
  if (fallback[status]) return raw || fallback[status];
  return 'Review sign-in failed. Check your connection and try again.';
}

function useNoIndex() {
  useEffect(() => {
    let meta = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    const created = !meta;
    if (!meta) { meta = document.createElement('meta'); meta.name = 'robots'; document.head.appendChild(meta); }
    const prev = meta.content;
    meta.content = 'noindex, nofollow';
    return () => { if (created) meta?.remove(); else if (meta) meta.content = prev; };
  }, []);
}

type Phase = 'idle' | 'submitting' | 'finishing';

export function ReviewerSignInPage() {
  useDocumentMeta('Review account sign-in · The Park Collectors App', 'Sign-in for the designated app review account only. Collectors should use the standard sign-in page.');
  useNoIndex();
  const { isLoaded, isSignedIn } = useUser();
  const { signOut } = useClerk();
  const { signIn } = useSignIn();
  const [, setLocation] = useLocation();
  const createSession = useCreateReviewerSession({ mutation: {
    gcTime: 0, retry: false,
    // A failed password check is not an expired member session. Override the
    // app's default mutation handler, which redirects all 401s to normal sign-in.
    onError: () => {},
  } });
  const resetRef = useRef(createSession.reset);
  resetRef.current = createSession.reset;
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState('');

  const emailOk = email.trim().length > 0 && email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const passwordOk = password.length >= 20 && password.length <= 128;
  const busy = phase !== 'idle';

  if (!isLoaded) return <div className="reviewer-page"><div className="reviewer-card surface"><div className="skeleton skeleton-wide" /><div className="skeleton reviewer-skeleton" /></div></div>;

  if (isSignedIn && phase === 'idle') {
    return <div className="reviewer-page">
      <Header />
      <section className="reviewer-card surface reveal" data-testid="panel-reviewer-signed-in">
        <ShieldCheck className="reviewer-icon" aria-hidden="true" />
        <h2 className="story">You are already signed in</h2>
        <p>Review sign-in never replaces an active session. Continue to your home page, or sign out first if you intend to switch to the review account.</p>
        <div className="reviewer-actions">
          <Link href="/" className="button-gold" data-testid="link-reviewer-continue-home">Continue home</Link>
          <button type="button" className="button-quiet" data-testid="button-reviewer-sign-out" onClick={() => { void signOut({ redirectUrl: `${basePath}/review-sign-in` }); }}><LogOut size={15} aria-hidden="true" />Sign out</button>
        </div>
      </section>
    </div>;
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || !emailOk || !passwordOk || isSignedIn) return;
    setError('');
    setPhase('submitting');
    const credentials = { email: email.trim(), password };
    try {
      let result;
      try { result = await createSession.mutateAsync({ data: credentials }); }
      catch (err) { setError(reviewerErrorMessage(err)); return; }
      const { ticket, reviewerUserId } = result;
      resetRef.current();
      setPhase('finishing');
      const ticketRes = await signIn.ticket({ ticket });
      if (ticketRes.error || signIn.status !== 'complete') { setError(GENERIC_FAIL); return; }
      let mismatch = false;
      let needsSetup = false;
      let navigated = false;
      const fin = await signIn.finalize({
        navigate: async ({ session, decorateUrl }) => {
          if (session?.user?.id !== reviewerUserId) { mismatch = true; return; }
          if (session.currentTask) { needsSetup = true; return; }
          navigated = true;
          const url = decorateUrl(`${basePath}/`);
          if (url.startsWith('http')) window.location.href = url; else setLocation('/');
        },
      });
      if (fin.error || mismatch || needsSetup || !navigated) {
        if (mismatch || needsSetup) { try { await signOut({ redirectUrl: `${basePath}/review-sign-in` }); } catch { /* ignore */ } }
        setError(GENERIC_FAIL);
      }
    } catch {
      setError(GENERIC_FAIL);
    } finally {
      setPassword('');
      resetRef.current();
      setPhase('idle');
    }
  };

  return <div className="reviewer-page">
    <Header />
    <form className="reviewer-card surface reveal" onSubmit={submit} noValidate data-testid="form-reviewer-sign-in" autoComplete="off">
      <div className="reviewer-notice"><KeyRound size={16} aria-hidden="true" /><p>Only the designated app review account works here. Use the separate review password you were given, not a Google password. Collectors should use the <Link href="/sign-in" data-testid="link-reviewer-standard-sign-in">standard sign-in</Link>.</p></div>
      <label>Review account email
        <input className="input-night" type="email" inputMode="email" autoComplete="username" maxLength={254} required value={email} disabled={busy} onChange={e => setEmail(e.target.value)} data-testid="input-reviewer-email" />
      </label>
      <label>Review password
        <input className="input-night" type="password" autoComplete="current-password" minLength={20} maxLength={128} required value={password} disabled={busy} onChange={e => setPassword(e.target.value)} data-testid="input-reviewer-password" aria-describedby="reviewer-password-hint" />
        <span id="reviewer-password-hint" className="reviewer-hint">20 to 128 characters.</span>
      </label>
      {error && <p className="form-error reviewer-error" role="alert" data-testid="text-reviewer-error">{error}</p>}
      {busy && <p className="reviewer-status" role="status" data-testid="status-reviewer-progress"><LoaderCircle size={14} className="reviewer-spin" aria-hidden="true" />{phase === 'submitting' ? 'Checking review credentials...' : 'Finishing secure sign-in...'}</p>}
      <button type="submit" className="button-gold form-submit" disabled={busy || !emailOk || !passwordOk} data-testid="button-reviewer-submit">Sign in to review account</button>
    </form>
  </div>;
}

function Header() {
  return <div className="title-block reveal"><div><div className="eyebrow">APP REVIEW ACCESS</div><h1 className="story">Review account sign-in</h1><p className="intro-copy">A private entrance for the app store review team. It opens one ordinary member account and grants no extra permissions.</p></div></div>;
}
