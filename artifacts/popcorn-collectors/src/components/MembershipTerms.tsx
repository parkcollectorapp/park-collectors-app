import { useState, type ReactNode } from 'react';
import { useUser } from '@clerk/react';
import { Link } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import {
  getGetMyTermsAgreementQueryKey, useGetMyTermsAgreement, useAcceptMembershipTerms,
  useOptOutOfArbitration, useGetMyProfile, getGetMyProfileQueryKey,
} from '@workspace/api-client-react';
import { TradingAgreement, TermsDocuments, validTradingAgreement, type TradingAgreementInput } from './TradingAgreement';
import { CHECKBOX_ACCEPTANCE_EVIDENCE } from '@workspace/api-zod/membership-terms';

function errorMessage(error: unknown) {
  return (error as {data?: {error?: string}})?.data?.error ?? 'We could not save your agreement. Please try again.';
}

export function MembershipTermsGate({ children }: { children: ReactNode }) {
  const status = useGetMyTermsAgreement({query: {queryKey: getGetMyTermsAgreementQueryKey(), staleTime: 0}});
  if (status.isLoading) return <section className="empty-panel" role="status">Checking your membership agreements…</section>;
  if (status.isError) return <section className="empty-panel surface" role="alert">
    <h2 className="story">Your agreements could not be opened</h2>
    <p>Your account and collection have not been changed.</p>
    <button className="button-gold" onClick={() => void status.refetch()}>Try again</button>
  </section>;
  if (!status.data?.accepted) return <TermsReview />;
  return <>{children}</>;
}

function TermsReview() {
  const [agreement, setAgreement] = useState<TradingAgreementInput>({});
  const [error, setError] = useState('');
  const save = useAcceptMembershipTerms();
  const qc = useQueryClient();
  return <section className="surface terms-review">
    <div className="eyebrow">REQUIRED FOR ALL MEMBERS</div>
    <h1 className="story">Review your member agreements</h1>
    <p>Please agree to the membership terms before continuing. Your profile, collection, wishlist, and listings will remain saved.</p>
    <form onSubmit={event => {
      event.preventDefault();
      if (!validTradingAgreement(agreement) || save.isPending) return;
      setError('');
      save.mutate({data: {
        tradingPolicyAccepted: true, tradingPolicyVersion: agreement.tradingPolicyVersion!,
        tradingPolicySignature: agreement.tradingPolicySignature!,
        acceptedPolicyIds: agreement.acceptedPolicyIds!,
      }}, {onSuccess: data => {
        qc.setQueryData(getGetMyTermsAgreementQueryKey(), data);
        void qc.invalidateQueries();
      }, onError: e => setError(errorMessage(e))});
    }}>
      <TradingAgreement value={agreement} onChange={setAgreement} />
      {error && <p role="alert" className="form-error">{error}</p>}
      <button className="button-gold" type="submit" disabled={!validTradingAgreement(agreement) || save.isPending}>
        {save.isPending ? 'Saving agreement…' : 'Agree & continue'}
      </button>
    </form>
  </section>;
}

function SignedTerms() {
  const status = useGetMyTermsAgreement();
  const optOut = useOptOutOfArbitration();
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState('');
  const qc = useQueryClient();
  if (status.isLoading) return <p role="status">Opening your agreement record…</p>;
  if (status.isError) return <section className="empty-panel" role="alert"><p>Your agreements could not be opened.</p><button onClick={() => void status.refetch()} className="button-gold">Try again</button></section>;
  if (!status.data?.accepted) return <TermsReview />;
  const record = status.data;
  const withinDeadline = !!record.arbitrationOptOutDeadline && new Date(record.arbitrationOptOutDeadline).getTime() >= Date.now();
  return <section className="surface terms-review">
    <h1 className="story">Your agreements</h1>
    <p>{record.signature === CHECKBOX_ACCEPTANCE_EVIDENCE ? 'Accepted by affirmative checkbox' : `Signed by ${record.signature}`} on {record.acceptedAt && new Date(record.acceptedAt).toLocaleString()}. Version: {record.version}.</p>
    {record.arbitrationVersion && <p>Arbitration agreement accepted: version {record.arbitrationVersion}.</p>}
    {record.arbitrationOptedOutAt ? <p role="status">Your arbitration opt-out was recorded on {new Date(record.arbitrationOptedOutAt).toLocaleString()}. Your other agreements and membership access are unchanged.</p>
      : <section><h2 className="story">Arbitration opt-out</h2>
        {record.arbitrationOptOutDeadline && <p>Your 30-day opt-out deadline: {new Date(record.arbitrationOptOutDeadline).toLocaleString()}.</p>}
        {withinDeadline && <form onSubmit={event => {
          event.preventDefault(); if (!confirmed || optOut.isPending) return;
          setError('');
          optOut.mutate({data: {confirm: true}}, {onSuccess: data => qc.setQueryData(getGetMyTermsAgreementQueryKey(), data), onError: e => setError(errorMessage(e))});
        }}>
          <label className="confirm-check"><input type="checkbox" required checked={confirmed} onChange={e => setConfirmed(e.target.checked)} /><span>I elect to opt out of the Arbitration Agreement and Class Action Waiver for my account.</span></label>
          <p>This records a written opt-out notice with your account and account email. It does not cancel your membership.</p>
          <button className="button-gold" disabled={!confirmed || optOut.isPending} type="submit">{optOut.isPending ? 'Recording opt-out…' : 'Record arbitration opt-out'}</button>
        </form>}
        {!withinDeadline && <p>The in-app 30-day opt-out window has ended. Contact the published legal address with any questions, including a notice you submitted earlier.</p>}
      </section>}
    {error && <p role="alert" className="form-error">{error}</p>}
    <p><Link href="/" className="text-link">Return to the app</Link></p>
  </section>;
}

export function MembershipTermsPage() {
  const { isSignedIn } = useUser();
  const profile = useGetMyProfile({query: {queryKey: getGetMyProfileQueryKey(), enabled: !!isSignedIn}});
  return <><section className="surface terms-review">
    <h1 className="story">Membership terms &amp; agreements</h1>
    <TermsDocuments />
  </section>{isSignedIn && profile.data ? <SignedTerms /> :
    <p>{isSignedIn ? <Link href="/account" className="button-gold">Complete your member profile</Link> : <Link href="/sign-in" className="button-gold">Sign in to review your agreement record</Link>}</p>}
  </>;
}
