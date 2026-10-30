import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AccountReferrals } from '@/components/AccountReferrals';
import { useQueryClient } from '@tanstack/react-query';
import { useLocation } from 'wouter';
import { CreditCard, LoaderCircle, LockKeyhole, RefreshCw, Sparkles, Star } from 'lucide-react';
import {
  clearMemberCaches, myMembershipKey, MembershipError, useMembershipStatus, useMyMembership,
  useOpenPortal, useStartCheckout, useVerifyCheckout, type MembershipPlan, type MyMembership,
} from '@/hooks/use-membership';
import '../membership.css';

export function FoundingBadge({ show, compact = false }: { show: boolean; compact?: boolean }) {
  if (!show) return null;
  return <span className={`founding-badge ${compact ? 'founding-badge-compact' : ''}`} data-testid="badge-free-year-member"><Star size={compact ? 10 : 12} fill="currentColor" aria-hidden="true" />Free year</span>;
}

export function FoundingSpotsPromo({ variant = 'landing' }: { variant?: 'landing' | 'signup' }) {
  const { data, isLoading, isError } = useMembershipStatus();
  const spotsLeft = data && data.freeYearSpotsLeft > 0;
  return <aside className={`founding-promo surface founding-promo-${variant}`} aria-live="polite" data-testid="promo-founding-spots">
    <div className="founding-promo-burst" aria-hidden="true" />
    <div className="eyebrow"><Sparkles size={13} aria-hidden="true" /> {spotsLeft ? 'FIRST 50 MEMBERS' : 'COLLECTOR MEMBERSHIP'}</div>
    {isLoading ? <div className="founding-promo-skeleton skeleton" aria-label="Loading free-year spots" />
      : isError || !data ? <p className="founding-promo-line story">10-day trial, then $4.99/month; or pay upfront</p>
      : <p className="founding-promo-line story" data-testid="text-free-year-spots">{spotsLeft ? `${data.freeYearSpotsLeft} of ${data.freeYearLimit} free-year spots left` : '10-day trial, then $4.99/month; or pay upfront'}</p>}
    {spotsLeft && <div className="founding-meter" aria-hidden="true"><span style={{ transform: `scaleX(${Math.max(0, Math.min(1, data.freeYearSpotsLeft / data.freeYearLimit))})` }} /></div>}
    <p className="founding-promo-note">First 50 Members get the app FREE for the 1st year. After that, choose a 10-day trial then monthly billing, $49.99 for one year, or $126 for three years. The monthly trial requires a card. Your free year starts when your collector profile is created.</p>
  </aside>;
}

function readCheckoutParams() {
  const params = new URLSearchParams(window.location.search);
  return { result: params.get('membership'), sessionId: params.get('session_id') };
}

function stripCheckoutParams() {
  const url = new URL(window.location.href);
  url.searchParams.delete('membership');
  url.searchParams.delete('session_id');
  window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
}

/** Runs after the collector profile exists. Renders children only once the server confirms access. */
export function MembershipCheck({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  const qc = useQueryClient();
  const [checkout] = useState(readCheckoutParams);
  const [canceled, setCanceled] = useState(checkout.result === 'canceled');
  const verifying = checkout.result === 'success' && Boolean(checkout.sessionId);
  const verify = useVerifyCheckout();
  const verifyRef = useRef(verify.mutate);
  verifyRef.current = verify.mutate;
  const started = useRef(false);
  const [verified, setVerified] = useState(!verifying);
  const me = useMyMembership({ enabled: verified });
  const allowWithoutAccess = location === '/account';

  const runVerify = () => {
    if (!checkout.sessionId) return;
    verifyRef.current(checkout.sessionId, {
      onSuccess: result => { qc.setQueryData(myMembershipKey, result); stripCheckoutParams(); setVerified(true); },
    });
  };
  useEffect(() => {
    if (verifying && !started.current) { started.current = true; runVerify(); }
    if (checkout.result === 'canceled') stripCheckoutParams();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const hasAccess = me.data?.hasAccess === true;
  const lostAccess = me.data && !hasAccess;
  useEffect(() => { if (lostAccess) clearMemberCaches(qc); }, [lostAccess, qc]);

  if (!verified) {
    if (verify.isError) return <section className="membership-panel surface" role="alert">
      <div className="membership-crest"><RefreshCw size={24} /></div>
      <div className="eyebrow">CHECKOUT RECEIVED</div>
      <h1 className="story">We couldn't confirm your subscription yet</h1>
      <p>{verify.error instanceof MembershipError && verify.error.data?.error ? verify.error.data.error : 'Payment confirmations can take a moment to arrive. Your profile and collection are safe.'}</p>
      <div className="gate-actions"><button type="button" className="button-gold" onClick={runVerify} disabled={verify.isPending} data-testid="button-retry-verify">{verify.isPending ? 'Checking…' : 'Check again'}</button><button type="button" className="button-quiet" onClick={() => { stripCheckoutParams(); setVerified(true); }}>Continue to membership</button></div>
    </section>;
    return <section className="membership-panel surface" role="status">
      <div className="membership-crest membership-crest-spin"><LoaderCircle size={24} className="animate-spin" /></div>
      <div className="eyebrow">ONE MOMENT</div>
      <h1 className="story">Confirming your membership…</h1>
      <p>We're verifying your checkout with the payment provider before opening the cabinet.</p>
    </section>;
  }

  if (me.isLoading) return <div className="membership-panel surface" role="status"><div className="skeleton membership-skeleton" /><p>Checking your collector membership…</p></div>;
  if (me.isError || !me.data) return <section className="membership-panel surface" role="alert">
    <div className="membership-crest"><LockKeyhole size={24} /></div>
    <h1 className="story">Membership could not be checked</h1>
    <p>{me.error instanceof MembershipError && me.error.status === 401 ? 'Your sign-in session has expired. Please sign in again.' : 'The cabinet stays closed until your membership is confirmed. Nothing has changed with your account.'}</p>
    <button type="button" className="button-gold" onClick={() => void me.refetch()} data-testid="button-retry-membership">Try again</button>
  </section>;

  if (hasAccess || allowWithoutAccess) return <>{allowWithoutAccess && !hasAccess && <MembershipNotice membership={me.data} />}{children}</>;
  // Referrals stay reachable for not-yet-paying Collectors; the catalog (children) stays gated.
  return <><MembershipRequired membership={me.data} canceled={canceled} onDismissCanceled={() => setCanceled(false)} /><AccountReferrals /></>;
}

function stateCopy(membership: MyMembership) {
  if (membership.state === 'paused') return { eyebrow: 'MEMBERSHIP PAUSED', title: 'Your cabinet is resting', body: 'Your subscription is paused or a payment needs attention. Your collection, wishlist, and profile are saved exactly as you left them — resume to open the catalog again.' };
  return { eyebrow: 'ONE LAST STEP', title: 'Start your collector membership', body: membership.freeAccessUntil ? 'Your free year has ended. Your profile, collection, and wishlist are saved — choose a membership plan to open the catalog again.' : 'The first 50 free-year spots have been claimed. Your profile and collection are kept — choose a membership plan to open the catalog.' };
}

function MembershipNotice({ membership }: { membership: MyMembership }) {
  return <div className="membership-notice surface" role="status"><LockKeyhole size={16} aria-hidden="true" /><span>{membership.state === 'paused' ? 'Your membership is paused.' : 'Your membership is not active yet.'} Choose a plan here; your profile and collection stay saved.</span></div>;
}

function MembershipRequired({ membership, canceled, onDismissCanceled }: { membership: MyMembership; canceled: boolean; onDismissCanceled: () => void }) {
  const copy = stateCopy(membership);
  const status = useMembershipStatus();
  const price = status.data?.monthlyPrice ?? '$4.99';
  return <section className="membership-panel membership-required surface" aria-labelledby="membership-required-title">
    <div className="membership-scene" aria-hidden="true"><div className="firework firework-one" /><div className="hero-castle"><i /><b /><span /></div></div>
    <div className="eyebrow">{copy.eyebrow}</div>
    <h1 id="membership-required-title" className="story">{copy.title}</h1>
    {canceled && <p className="membership-alert" role="alert">Checkout was canceled — no charge was made. Your profile is saved whenever you're ready. <button type="button" className="clear-button" onClick={onDismissCanceled}>Dismiss</button></p>}
    <p>{copy.body}</p>
    <p className="membership-price story">{price}/month after a 10-day free trial, or $49.99 for 12 months / $126 for 36 months</p>
    <ManageMembershipActions membership={membership} />
    <p className="auth-footnote">Member number {membership.memberNumber}. Payments are handled securely by Stripe.</p>
  </section>;
}

export function ManageMembershipActions({ membership, allowPlanCheckout = true }: { membership: MyMembership; allowPlanCheckout?: boolean }) {
  const checkout = useStartCheckout();
  const portal = useOpenPortal();
  const status = useMembershipStatus();
  const [error, setError] = useState('');
  const goCheckout = (plan: MembershipPlan) => {
    setError('');
    checkout.mutate(plan, {
      onSuccess: ({ url }) => { window.location.assign(url); },
      onError: err => setError(err instanceof MembershipError && err.status === 503 ? 'Subscriptions are opening shortly. Please check back soon.' : (err instanceof MembershipError && err.data?.error) || 'That could not be opened. Please try again.'),
    });
  };
  const goPortal = () => {
    setError('');
    portal.mutate(undefined, {
      onSuccess: ({ url }) => { window.location.assign(url); },
      onError: err => setError(err instanceof MembershipError && err.data?.error || 'Billing settings could not be opened. Please try again.'),
    });
  };
  const plans = status.data?.plans;
  const monthlyAvailable = plans?.monthly.available ?? membership.checkoutAvailable;
  const annualAvailable = plans?.annual.available ?? false;
  const threeYearAvailable = plans?.threeYear.available ?? false;
  const busy = checkout.isPending || portal.isPending;
  return <div className="membership-actions">
    {membership.hasSubscription && <button type="button" className="button-quiet" disabled={busy} onClick={goPortal} data-testid="button-manage-subscription">{portal.isPending ? <><LoaderCircle size={16} className="animate-spin" /> Opening…</> : <><CreditCard size={16} /> {membership.state === 'paused' ? 'Resume or update payment' : 'Manage monthly plan'}</>}</button>}
    {allowPlanCheckout && <div className="membership-plan-options">
      <article className="membership-plan-option">
        <div><strong>$4.99 / month</strong><p>10-day free trial. A card is required now; your monthly charge starts after the trial.</p></div>
        <button type="button" className="button-gold" disabled={!monthlyAvailable || busy || membership.hasSubscription} onClick={() => goCheckout('monthly')} data-testid="button-start-subscription">{checkout.isPending && checkout.variables === 'monthly' ? <><LoaderCircle size={16} className="animate-spin" /> Opening checkout…</> : <><CreditCard size={16} /> {monthlyAvailable ? (membership.hasSubscription ? 'Manage monthly plan' : 'Start 10-day free trial') : 'Monthly plan opening shortly'}</>}</button>
      </article>
      <article className="membership-plan-option">
        <div><strong>$49.99 upfront</strong><p>One payment for 12 months of full access.</p></div>
        <button type="button" className="button-quiet" disabled={!annualAvailable || busy} onClick={() => goCheckout('annual')} data-testid="button-start-annual">{checkout.isPending && checkout.variables === 'annual' ? <><LoaderCircle size={16} className="animate-spin" /> Opening checkout…</> : <><CreditCard size={16} /> {annualAvailable ? 'Pay for 1 year' : 'Upfront plan opening shortly'}</>}</button>
      </article>
      <article className="membership-plan-option">
        <div><strong>$126 upfront</strong><p>One payment for 36 months of full access.</p></div>
        <button type="button" className="button-quiet" disabled={!threeYearAvailable || busy} onClick={() => goCheckout('three_year')} data-testid="button-start-three-year">{checkout.isPending && checkout.variables === 'three_year' ? <><LoaderCircle size={16} className="animate-spin" /> Opening checkout…</> : <><CreditCard size={16} /> {threeYearAvailable ? 'Pay for 3 years' : 'Upfront plan opening shortly'}</>}</button>
      </article>
    </div>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </div>;
}

/** Account section: shows time-limited free access and subscription management. */
export function AccountMembership() {
  const me = useMyMembership({ enabled: true });
  if (me.isLoading) return <div className="skeleton membership-skeleton" aria-label="Loading membership" />;
  if (me.isError || !me.data) return <div className="membership-card surface" role="alert"><p>Membership details could not be loaded.</p><button type="button" className="button-quiet" onClick={() => void me.refetch()}>Try again</button></div>;
  const m = me.data;
  const inFreeYear = m.state === 'free_year';
  const label = m.lifetimeFree ? 'Lifetime free membership — no subscription required'
    : inFreeYear && m.freeAccessUntil
    ? `Free year ends ${new Date(m.freeAccessUntil).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })} — then $4.99/month`
    : m.paidAccessUntil
    ? `${m.paidPlan === 'three_year' ? 'Three-year' : 'Annual'} plan active until ${new Date(m.paidAccessUntil).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`
    : m.hasSubscription ? (m.state === 'active' ? 'Monthly membership active' : 'Monthly membership paused')
    : m.state === 'active' ? 'Active monthly membership' : m.state === 'paused' ? 'Membership paused' : 'Subscription not started';
  return <section className="membership-card surface" aria-labelledby="account-membership-title" data-testid="section-account-membership">
    <div className="form-section-title"><Star size={20} /><div><h2 id="account-membership-title" className="story">Membership</h2><p>Member number {m.memberNumber}</p></div></div>
    <p className="membership-state" data-testid="text-membership-state"><FoundingBadge show={inFreeYear} /> {label}</p>
    {!inFreeYear && !m.lifetimeFree && (!m.hasAccess || m.hasSubscription) &&
      <ManageMembershipActions membership={m} allowPlanCheckout={!m.hasAccess} />}
  </section>;
}
