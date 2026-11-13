import { useState, type FormEvent, type ReactNode } from 'react';
import { useClerk, useUser } from '@clerk/react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useLocation } from 'wouter';
import { LoaderCircle, LockKeyhole, Star } from 'lucide-react';
import {
  getGetCollectorSummaryQueryKey, getGetMyProfileQueryKey, getGetMyShelfQueryKey,
  useGetMyProfile, useSaveMyProfile,
} from '@workspace/api-client-react';
import { MembershipCheck } from '@/components/Membership';
import { MemberWelcome } from '@/components/MemberWelcome';
import { HomeScreenInstall } from './HomeScreenInstall';
import { MemberTypeField, memberTypeChoice, type MemberType } from './MemberTypeField';
import { TradingAgreement, validTradingAgreement, type TradingAgreementInput } from './TradingAgreement';
import { MembershipTermsGate } from './MembershipTerms';
import { ReferralCodeField } from './ReferralCodeField';
import { clearReferralCode, readReferralCode } from '@/lib/referralCapture';

const groupUrl = 'https://www.facebook.com/groups/895327649867493';
const completionDraftStorageKey = (userId: string) => `collector-profile-completion-draft:${userId}`;

type ProfileCompletionDraft = { name?: string; phone?: string; memberType?: MemberType | '' };

function readCompletionDraft(userId?: string): ProfileCompletionDraft {
  if (!userId) return {};
  try {
    const stored = JSON.parse(sessionStorage.getItem(completionDraftStorageKey(userId)) ?? '{}');
    if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return {};
    return {
      name: typeof stored.name === 'string' ? stored.name : undefined,
      phone: typeof stored.phone === 'string' ? stored.phone : undefined,
      memberType: memberTypeChoice(stored.memberType),
    };
  } catch {
    return {};
  }
}

function clearCompletionDraft(userId?: string) {
  if (!userId) return;
  try {
    sessionStorage.removeItem(completionDraftStorageKey(userId));
  } catch {
    // Keep profile completion from failing if session storage is unavailable.
  }
}

function saveCompletionDraft(userId: string | undefined, draft: ProfileCompletionDraft) {
  if (!userId) return;
  try {
    sessionStorage.setItem(completionDraftStorageKey(userId), JSON.stringify(draft));
  } catch {
    // Keep the form usable if session storage is unavailable.
  }
}

export function apiFailure(error: unknown): { status?: number; data?: { error?: string; code?: string } } {
  return error && typeof error === 'object'
    ? error as { status?: number; data?: { error?: string; code?: string } }
    : {};
}

export function CollectorProfileGate({ children }: { children: ReactNode }) {
  const { isLoaded, isSignedIn, user } = useUser();
  const { signOut } = useClerk();
  const [location] = useLocation();
  const bypass = location === '/privacy' || location === '/terms' || location === '/contact' || location.startsWith('/sign-');
  const isLanding = location === '/';
  const basePath = import.meta.env.BASE_URL.replace(/\/$/, '');
  const enabled = Boolean(isLoaded && isSignedIn && !bypass);
  const profile = useGetMyProfile({
    query: {
      queryKey: getGetMyProfileQueryKey(),
      enabled,
      refetchInterval: 15_000,
      refetchOnWindowFocus: true,
      retry: (attempt, error) => (apiFailure(error).status ?? 500) >= 500 && attempt < 1,
    },
  });

  if (bypass) return <>{children}</>;
  // The public home route renders only the welcome page while Clerk loads.
  if (isLanding && !isLoaded) return <>{children}</>;
  if (!isLoaded) return <div className="empty-panel" role="status"><LoaderCircle className="animate-spin" /><p>Checking your collector access…</p></div>;
  if (!isSignedIn && isLanding) return <>{children}</>;
  // Shared listings provide their own sign-in prompt that returns to the exact listing.
  // No listing data is rendered until signed in; all member gates below still apply.
  if (!isSignedIn && (location === '/listings' || location === '/guest-order' || /^\/listings\/[^/]+$/.test(location))) return <>{children}</>;
  if (!isSignedIn) return <SignInRequired />;
  if (profile.isLoading) return <div className="empty-panel" role="status"><LoaderCircle className="animate-spin" /><p>Opening your collector profile…</p></div>;
  const failure = apiFailure(profile.error);
  if (failure.data?.code === 'ACCOUNT_SUSPENDED') return <section className="empty-panel surface" role="alert">
    <h1 className="story">Your account is suspended</h1>
    <p>Contact the app owner for help. Your collection and order history have not been deleted.</p>
    <Link href="/contact" className="button-gold">Contact the owner</Link>
    <Link href="/delete-account" className="button-quiet">Request account deletion</Link>
    <button type="button" className="button-quiet" onClick={() => void profile.refetch()}>Check access again</button>
    <button type="button" className="button-quiet" onClick={() => void signOut({ redirectUrl: `${window.location.origin}${basePath}/sign-in` })}>Sign out</button>
  </section>;
  if (profile.data) return <MembershipTermsGate>{user
    ? <MemberWelcome key={user.id} memberId={user.id}><MembershipCheck>{(location === '/' || location === '/catalog') && <HomeScreenInstall key={user.id} memberId={user.id} />}{children}</MembershipCheck></MemberWelcome>
    : <MembershipCheck>{children}</MembershipCheck>}</MembershipTermsGate>;
  if (failure.status === 404 && failure.data?.error === 'Collector profile not found.') {
    return <CompleteCollectorProfile />;
  }
  return <section className="empty-panel surface" role="alert">
    <h1 className="story">Your collection could not be opened</h1>
    <p>{failure.status === 401 ? 'Your sign-in session has expired. Please sign in again.' : 'The app could not load your collector profile. Your collection has not been changed.'}</p>
    <button type="button" className="button-gold" onClick={() => void profile.refetch()}>Try again</button>
    {failure.status === 401 && <button type="button" className="button-quiet" onClick={() => void signOut({ redirectUrl: `${window.location.origin}${basePath}/sign-in` })}>Sign out and sign in again</button>}
  </section>;
}

function SignInRequired() {
  return <section className="signed-out-panel surface" aria-labelledby="catalog-access-title">
    <LockKeyhole size={28} />
    <div className="eyebrow">MEMBERS' COLLECTOR CABINET</div>
    <h1 id="catalog-access-title" className="story">Sign in to enter the catalog</h1>
    <p>Bucket details and the collector cabinet are reserved for members. Sign in or create an account to continue.</p>
    <div className="gate-actions">
      <Link href="/sign-in" className="button-gold">Sign in</Link>
      <Link href="/sign-up" className="button-quiet">Create an account</Link>
    </div>
  </section>;
}

function pendingProfile(): TradingAgreementInput & { name?: string; phone?: string; groupConfirmed?: boolean; memberType?: MemberType } {
  try {
    return JSON.parse(sessionStorage.getItem('collector-signup-profile') ?? '{}');
  } catch {
    return {};
  }
}

function CompleteCollectorProfile() {
  const { user } = useUser();
  const [pending] = useState(pendingProfile);
  const [draft] = useState(() => readCompletionDraft(user?.id));
  const [name, setName] = useState(draft.name ?? pending.name ?? user?.fullName ?? '');
  const [phone, setPhone] = useState(draft.phone ?? pending.phone ?? '');
  const [memberType, setMemberType] = useState<MemberType | ''>(draft.memberType || memberTypeChoice(pending.memberType));
  const [confirmed, setConfirmed] = useState(pending.groupConfirmed === true);
  const [agreement, setAgreement] = useState<TradingAgreementInput>(() => validTradingAgreement(pending) ? pending : {});
  const [message, setMessage] = useState('');
  const save = useSaveMyProfile();
  const qc = useQueryClient();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!confirmed || !memberType || !validTradingAgreement(agreement) || save.isPending) return;
    setMessage('');
    save.mutate({
      data: {
        name: name.trim(), phone: phone.trim(), groupConfirmed: true,
        memberType,
        shareCollection: true, showContact: false, releaseEmails: true,
        tradingPolicyAccepted: agreement.tradingPolicyAccepted,
        tradingPolicySignature: agreement.tradingPolicySignature,
        tradingPolicyVersion: agreement.tradingPolicyVersion,
        acceptedPolicyIds: agreement.acceptedPolicyIds,
        referralCode: readReferralCode() || undefined,
      },
    }, {
      onSuccess: profile => {
        sessionStorage.removeItem('collector-signup-profile');
        clearCompletionDraft(user?.id);
        clearReferralCode();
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
      <label>Your name<input className="input-night" autoComplete="name" required minLength={1} maxLength={120} value={name} onChange={e => { const nextName = e.target.value; setName(nextName); saveCompletionDraft(user?.id, { name: nextName, phone, memberType }); }} /></label>
      <label>Email address<input className="input-night" type="email" readOnly value={user?.primaryEmailAddress?.emailAddress ?? ''} /></label>
      <label>Phone number<input className="input-night" type="tel" autoComplete="tel" required minLength={5} maxLength={40} value={phone} onChange={e => { const nextPhone = e.target.value; setPhone(nextPhone); saveCompletionDraft(user?.id, { name, phone: nextPhone, memberType }); }} /></label>
      <MemberTypeField value={memberType} required onChange={value => { setMemberType(value); saveCompletionDraft(user?.id, { name, phone, memberType: value }); }} />
      <ReferralCodeField />
      <label className="confirm-check"><input type="checkbox" required checked={confirmed} onChange={e => setConfirmed(e.target.checked)} /><span>I confirm that I am a member of the Facebook group. I understand this app cannot verify membership.</span></label>
      <TradingAgreement value={agreement} onChange={setAgreement} />
      <p className="auth-footnote">Your collection and wishlist are shared with signed-in members unless you make them private in Account settings. Contact information stays hidden unless you opt in. New-release email alerts start enabled; you can turn them off in Account settings. <Link href="/privacy">Privacy Policy</Link></p>
      {message && <p className="form-error" role="alert">{message}</p>}
      <button className="button-gold form-submit" type="submit" disabled={!confirmed || !name.trim() || phone.trim().length < 5 || !validTradingAgreement(agreement) || save.isPending}>{save.isPending ? 'Saving profile…' : 'Save profile & continue'}</button>
    </form>
  </section>;
}
