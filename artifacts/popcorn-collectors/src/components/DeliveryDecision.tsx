import { useState, type FormEvent } from 'react';
import { AlertTriangle, ClipboardCheck, PackageCheck, ShieldAlert } from 'lucide-react';
import type { MarketplaceOrder, MarketplaceOrderActionIssueCategory } from '@workspace/api-client-react';
import { MessageButton } from './Messages';

export const ISSUE_MAX = 2000;
export const issueCategoryLabels: Record<MarketplaceOrderActionIssueCategory, string> = {
  description: 'Not as described', packaging: 'Packaging problem', damage: 'Arrived damaged', missing: 'Missing item or parts', other: 'Something else',
};
const INSPECT = ['Matches the listing description and photos', 'Packaging arrived intact', 'No new damage, dents, scratches, or stains', 'Nothing is missing (lids, straps, backers, parts)'];
export type IssueExtra = { issueCategory?: MarketplaceOrderActionIssueCategory; issueDetails?: string };
type Run = (action: 'receive' | 'report_issue' | 'resolve_issue', extra?: IssueExtra) => void;

export const issueOpen = (order: MarketplaceOrder) => !!order.deliveryIssue && !order.deliveryIssue.resolvedAt;

export function DeliveryIssueNotice({ order }: { order: MarketplaceOrder }) {
  const i = order.deliveryIssue;
  if (!i) return null;
  const label = issueCategoryLabels[i.category as MarketplaceOrderActionIssueCategory] ?? i.category;
  const released=order.state==='released';
  return <div className={i.resolvedAt ? 'delivery-issue resolved' : 'delivery-issue'} data-testid={`status-delivery-issue-${order.id}`}>
    <strong><ShieldAlert size={15} /> {i.resolvedAt ? 'Delivery problem resolved by admin' : released ? 'Problem reported after seller payout. Admin review is available, but the transfer cannot be undone.' : 'Delivery problem reported. Payout is on hold for admin review.'}</strong>
    <span className="order-meta">{label} · reported {new Date(i.reportedAt).toLocaleString()}</span>
    <p className="issue-details" data-testid={`text-issue-details-${order.id}`}>{i.details}</p>
    {i.resolvedAt && <p className="order-meta" data-testid={`text-issue-resolution-${order.id}`}>Resolution ({new Date(i.resolvedAt).toLocaleDateString()}): {i.resolution}</p>}
  </div>;
}

export function DeliveryDecision({ order, canAccept, canReport, pending, run, contactSeller }: { order: MarketplaceOrder; canAccept: boolean; canReport: boolean; pending: boolean; run: Run; contactSeller: boolean }) {
  const [satisfied, setSatisfied] = useState(false);
  const [irreversible, setIrreversible] = useState(false);
  const [problemOpen, setProblemOpen] = useState(false);
  const [category, setCategory] = useState<MarketplaceOrderActionIssueCategory | ''>('');
  const [details, setDetails] = useState('');
  const [formError, setFormError] = useState('');
  const released = order.state === 'released';
  const open = issueOpen(order);
  if (!canAccept && !canReport && !(open && contactSeller)) return null;
  const submitIssue = (e: FormEvent) => {
    e.preventDefault();
    if (!category) { setFormError('Choose what went wrong.'); return; }
    if (!details.trim()) { setFormError('Describe the problem so the admin can review it.'); return; }
    if (details.length > ISSUE_MAX) { setFormError(`Keep details to ${ISSUE_MAX} characters.`); return; }
    setFormError('');
    run('report_issue', { issueCategory: category, issueDetails: details.trim() });
  };
  const intro = order.state === 'paid'
    ? 'Only accept if you have actually received this item in hand, even if tracking has not updated.'
    : order.state === 'shipped' ? 'When the package is in your hands, inspect it before deciding.'
    : order.state === 'delivered' ? 'Delivery is recorded. Accept now to release funds sooner. If you do not accept or report a problem, eligible funds automatically release 24 hours after delivery was recorded. If a payout failed, accepting again retries it.' : '';
  return <section className="delivery-decision" data-testid={`panel-delivery-decision-${order.id}`}>
    <div className="eyebrow"><ClipboardCheck size={12} /> {released ? 'AFTER PAYOUT' : 'YOUR DELIVERY DECISION'}</div>
    {open && !released && <p className="market-warning" data-testid={`text-issue-hold-${order.id}`}><AlertTriangle size={15} /> Accepting and releasing are paused while the admin reviews your report. You can still message the seller.</p>}
    {canAccept && <>
      {intro && <p className="order-meta" data-testid={`text-decision-intro-${order.id}`}>{intro}</p>}
      <ul className="inspect-list" aria-label="Inspection checklist">{INSPECT.map(t => <li key={t}>{t}</li>)}</ul>
      <label className="check-line"><input type="checkbox" checked={satisfied} onChange={e => setSatisfied(e.target.checked)} data-testid={`check-satisfied-${order.id}`} /> I received this item and it is satisfactory.</label>
      <label className="check-line"><input type="checkbox" checked={irreversible} onChange={e => setIrreversible(e.target.checked)} data-testid={`check-irreversible-${order.id}`} /> I understand this releases the funds to the seller and cannot be undone.</label>
      <p className="order-meta">Leaving a review afterward is optional and never delays the payout.</p>
    </>}
    {canReport && released && <p className="market-warning" data-testid={`text-released-disclosure-${order.id}`}><AlertTriangle size={15} /> Funds were already released to the seller. Reporting cannot undo that payout, but the admin will still review it.</p>}
    <div className="order-actions">
      {canAccept && <button type="button" className="button-gold" disabled={pending || !satisfied || !irreversible} onClick={() => run('receive')} data-testid={`button-receive-${order.id}`}><PackageCheck size={14} /> {pending ? 'Working…' : 'Delivered and accepted'}</button>}
      {canReport && <button type="button" className="small-action danger-action" disabled={pending} onClick={() => setProblemOpen(!problemOpen)} aria-expanded={problemOpen} data-testid={`button-report-problem-${order.id}`}><ShieldAlert size={13} /> Report a problem</button>}
      {contactSeller && <MessageButton memberId={order.sellerId} memberName={order.sellerName} label="Contact seller" testId={`button-contact-seller-${order.id}`} />}
    </div>
    {canReport && problemOpen && <form className="ship-form issue-form" onSubmit={submitIssue} data-testid={`form-issue-${order.id}`}>
      <label>What went wrong?<select className="input-night" value={category} onChange={e => setCategory(e.target.value as MarketplaceOrderActionIssueCategory)} data-testid={`select-issue-category-${order.id}`}>
        <option value="">Choose one</option>
        {(Object.keys(issueCategoryLabels) as MarketplaceOrderActionIssueCategory[]).map(k => <option key={k} value={k}>{issueCategoryLabels[k]}</option>)}
      </select></label>
      <label>Details<textarea className="input-night" rows={4} maxLength={ISSUE_MAX} value={details} onChange={e => setDetails(e.target.value)} data-testid={`input-issue-details-${order.id}`} /></label>
      <span className="order-meta">{details.length}/{ISSUE_MAX}</span>
      {formError && <p className="form-error" role="alert">{formError}</p>}
      <button className="button-gold" disabled={pending} data-testid={`button-submit-issue-${order.id}`}>{pending ? 'Sending…' : 'Escalate to admin and hold funds'}</button>
    </form>}
  </section>;
}

export function ResolveIssueForm({ order, pending, run }: { order: MarketplaceOrder; pending: boolean; run: Run }) {
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) { setErr('Write the resolution before closing this issue.'); return; }
    setErr(''); run('resolve_issue', { issueDetails: text.trim() });
  };
  return <form className="ship-form issue-form" onSubmit={submit} data-testid={`form-resolve-${order.id}`}>
    <label>Admin resolution<textarea className="input-night" rows={3} maxLength={ISSUE_MAX} value={text} onChange={e => setText(e.target.value)} data-testid={`input-resolution-${order.id}`} /></label>
    <span className="order-meta">Resolving lifts the hold. Release and refund remain separate steps.</span>
    {err && <p className="form-error" role="alert">{err}</p>}
    <button className="button-gold" disabled={pending} data-testid={`button-resolve-issue-${order.id}`}>{pending ? 'Saving…' : 'Mark issue resolved'}</button>
  </form>;
}
