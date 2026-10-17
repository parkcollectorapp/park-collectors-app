import { useState, type FormEvent, type ReactNode } from 'react';
import { useUser } from '@clerk/react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useLocation } from 'wouter';
import { LoaderCircle, Star } from 'lucide-react';
import {
  getGetCollectorSummaryQueryKey, getGetMyProfileQueryKey, getGetMyShelfQueryKey,
  useGetMyProfile, useSaveMyProfile,
} from '@workspace/api-client-react';

const groupUrl = 'https://www.facebook.com/groups/895327649867493';

export function apiFailure(error: unknown): { status?: number; data?: { error?: string } } {
  return error && typeof error === 'object'
    ? error as { status?: number; data?: { error?: string } }
    : {};
}

export function CollectorProfileGate({ children }: { children: ReactNode }) {
  const { isLoaded, isSignedIn } = useUser();
  const [location] = useLocation();
  const bypass = location === '/privacy' || location === '/contact' || location.startsWith('/sign-');
  const enabled = Boolean(isLoaded && isSignedIn && !bypass);
  const profile = useGetMyProfile({
    query: {
      queryKey: getGetMyProfileQueryKey(),
      enabled,
      retry: (attempt, error) => (apiFailure(error).status ?? 500) >= 500 && attempt < 1,
    },
  });

  if (bypass || !isSignedIn) return <>{children}</>;
  if (profile.isLoading) return <div className="empty-panel" role="status"><LoaderCircle className="animate-spin" /><p>Opening your collector profile…</p></div>;
  if (profile.data) return <>{children}</>;
  const failure = apiFailure(profile.error);
  if (failure.status === 404 && failure.data?.error === 'Collector profile not found.') {
    return <CompleteCollectorProfile />;
  }
  return <section className="empty-panel surface" role="alert">
    <h1 className="story">Your collection could not be opened</h1>
    <p>{failure.status === 401 ? 'Your sign-in session has expired. Please sign in again.' : 'The app could not load your collector profile. Your collection has not been changed.'}</p>
    <button type="button" className="button-gold" onClick={() => void profile.refetch()}>Try again</button>
    {failure.status === 401 && <p><Link href="/sign-in" className="text-link">Sign in again</Link></p>}
  </section>;
}

function pendingProfile(): { name?: string; phone?: string; groupConfirmed?: boolean } {
  try {
    return JSON.parse(sessionStorage.getItem('collector-signup-profile') ?? '{}');
  } catch {
    return {};
  }
}

function CompleteCollectorProfile() {
  const { user } = useUser();
  const [pending] = useState(pendingProfile);
  const [name, setName] = useState(pending.name ?? user?.fullName ?? '');
  const [phone, setPhone] = useState(pending.phone ?? '');
  const [confirmed, setConfirmed] = useState(pending.groupConfirmed === true);
  const [message, setMessage] = useState('');
  const save = useSaveMyProfile();
  const qc = useQueryClient();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!confirmed || save.isPending) return;
    setMessage('');
    save.mutate({
      data: {
        name: name.trim(), phone: phone.trim(), groupConfirmed: true,
        shareCollection: false, showContact: false, releaseEmails: true,
      },
    }, {
      onSuccess: profile => {
        sessionStorage.removeItem('collector-signup-profile');
        qc.setQueryData(getGetMyProfileQueryKey(), profile);
        void qc.invalidateQueries({ queryKey: getGetMyShelfQueryKey() });
        void qc.invalidateQueries({ queryKey: getGetCollectorSummaryQueryKey() });
      },
      onError: error => setMessage(apiFailure(error).data?.error ?? 'Your profile could not be saved. Please try again; no collection changes have been made.'),
    });
  };

  return <section>
    <div className="title-block"><div className="eyebrow">ONE MORE STEP</div><h1 className="story">Complete your collector profile</h1><p>You’re signed in. Save your name, phone number, and group confirmation to start adding buckets to your collection.</p></div>
    <form className="auth-gate surface" onSubmit={submit}>
      <div className="group-gate"><div className="group-icon"><Star size={22} /></div><div>
        <strong>Join our collector group</strong>
        <p>We ask for your confirmation, but the app cannot verify Facebook membership.</p>
        <a className="button-quiet group-open" href={groupUrl} target="_blank" rel="noreferrer">Open the Facebook group</a>
      </div></div>
      <label>Your name<input className="input-night" autoComplete="name" required minLength={1} maxLength={120} value={name} onChange={e => setName(e.target.value)} /></label>
      <label>Email address<input className="input-night" type="email" readOnly value={user?.primaryEmailAddress?.emailAddress ?? ''} /></label>
      <label>Phone number<input className="input-night" type="tel" autoComplete="tel" required minLength={5} maxLength={40} value={phone} onChange={e => setPhone(e.target.value)} /></label>
      <label className="confirm-check"><input type="checkbox" required checked={confirmed} onChange={e => setConfirmed(e.target.checked)} /><span>I confirm that I am a member of the Facebook group. I understand this app cannot verify membership.</span></label>
      <p className="auth-footnote">Your collection and contact information are private by default. New-release email alerts start enabled; you can turn them off in Account settings. <Link href="/privacy">Privacy Policy</Link></p>
      {message && <p className="form-error" role="alert">{message}</p>}
      <button className="button-gold form-submit" type="submit" disabled={!confirmed || !name.trim() || phone.trim().length < 5 || save.isPending}>{save.isPending ? 'Saving profile…' : 'Save profile & continue'}</button>
    </form>
  </section>;
}
