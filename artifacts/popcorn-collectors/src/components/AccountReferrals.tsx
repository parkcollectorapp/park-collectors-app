import { useState } from 'react';
import { Copy, Gift, LoaderCircle, TriangleAlert } from 'lucide-react';
import { useGetMyReferrals, getGetMyReferralsQueryKey } from '@workspace/api-client-react';
import type { GetMyReferrals200 } from '@workspace/api-client-react';
import { copyToClipboard, referralShareLink } from '@/lib/referralCapture';
import './referrals.css';

const basePath = import.meta.env.BASE_URL.replace(/\/$/, '');
const months = (n: number) => `${n} ${n === 1 ? 'month' : 'months'}`;

export function formatBillingCredit(cents: number | null | undefined) {
  if (cents == null) return 'Not available right now';
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100);
}

export function AccountReferrals() {
  const query = useGetMyReferrals({ query: { queryKey: getGetMyReferralsQueryKey(), retry: 1, refetchInterval: 30_000 } });
  return <section className="referral-panel surface" aria-labelledby="referral-title" data-testid="panel-referrals">
    <div className="form-section-title"><Gift size={20} /><div><h2 id="referral-title" className="story">Invite a fellow Collector</h2><p>Private to you. We never show who joined with your link.</p></div></div>
    {query.isLoading ? <div className="loading-grid" aria-label="Loading referrals"><div className="skeleton skeleton-wide" /><div className="skeleton" /></div>
      : query.isError || !query.data ? <div className="referral-note" role="alert"><p>Your referral details could not be loaded. Nothing about your membership has changed.</p><button type="button" className="button-quiet" onClick={() => void query.refetch()}>Try again</button></div>
      : <ReferralDetails data={query.data} />}
  </section>;
}

export function ReferralDetails({ data }: { data: GetMyReferrals200 }) {
  if (!data.eligible) return <div className="referral-note" data-testid="text-referral-ineligible"><p>The referral program is for accounts with the <strong>Collector</strong> member type. Your account isn't set as a Collector, so there's no share link here.</p><p className="referral-hint">We won't change your member type for you. If you're a Collector, you can choose it in Your details below.</p></div>;
  return <>
    {data.code ? <ShareLink code={data.code} /> : <p className="referral-note">Your share link is being prepared. Check back shortly.</p>}
    <dl className="referral-stats">
      <div><dt>Friends joined</dt><dd data-testid="text-referral-total">{data.totalReferrals}</dd></div>
      <div><dt>Free months earned</dt><dd data-testid="text-referral-earned">{data.earnedMonths}</dd></div>
      <div><dt>Months sent to billing (all time)</dt><dd data-testid="text-referral-credited">{data.creditedMonths}</dd></div>
      <div><dt>Banked, not yet applied</dt><dd data-testid="text-referral-pending">{data.pendingCreditMonths}</dd></div>
      <div className="referral-stat-wide"><dt>Current billing credit on your account</dt><dd data-testid="text-referral-balance">{formatBillingCredit(data.billingCreditCents)}</dd></div>
    </dl>
    <p className="referral-hint" data-testid="text-referral-credited-explainer">"Months sent to billing" is a running total of {months(data.creditedMonths)} ever added to your billing account. It is not how many free months you have left; some may already have been used on past bills. {data.billingCreditCents == null ? 'Your current credit balance can\'t be confirmed right now, so we aren\'t showing a guess.' : 'The current credit amount above is what is left to use right now.'}</p>
    {data.syncError && <p className="referral-warning" role="status" data-testid="text-referral-sync-error"><TriangleAlert size={15} /> Some earned months haven't been added to billing yet. They are waiting for an automatic retry or owner review and are <strong>not credited</strong> until then.</p>}
    <div className="referral-rules"><h3 className="story">How rewards work</h3><ul>
      <li>You earn one free $4.99 membership month after the person you invited makes their first successful membership payment.</li>
      <li>Sign-ups that haven't paid yet don't earn anything.</li>
      <li>Rewards stack: each qualifying friend adds another month.</li>
      <li>If your own billing hasn't started, earned months are banked and applied once it does.</li>
      <li>Rewards are billing credit only. No cash value and they can't be transferred.</li>
      <li>Free-year and lifetime access stay exactly as they are.</li>
    </ul></div>
  </>;
}

function ShareLink({ code }: { code: string }) {
  const link = referralShareLink(window.location.origin, basePath, code);
  const [state, setState] = useState<'idle' | 'busy' | 'copied' | 'manual'>('idle');
  const copy = async () => { setState('busy'); setState(await copyToClipboard(link) ? 'copied' : 'manual'); };
  return <div className="referral-share">
    <label htmlFor="referral-link">Your share link</label>
    <div className="referral-share-row">
      <input id="referral-link" className="input-night" readOnly value={link} data-testid="input-referral-link" onFocus={e => e.currentTarget.select()} />
      <button type="button" className="button-gold" onClick={() => void copy()} disabled={state === 'busy'} data-testid="button-copy-referral">{state === 'busy' ? <LoaderCircle size={16} className="animate-spin" /> : <Copy size={16} />}{state === 'copied' ? 'Copied' : 'Copy link'}</button>
    </div>
    <p className="referral-hint">Code: <strong>{code}</strong></p>
    {state === 'copied' && <p className="success-message" role="status">Link copied.</p>}
    {state === 'manual' && <p className="referral-warning" role="status" data-testid="text-copy-fallback">Your browser blocked copying. Select the link above and copy it manually.</p>}
  </div>;
}
