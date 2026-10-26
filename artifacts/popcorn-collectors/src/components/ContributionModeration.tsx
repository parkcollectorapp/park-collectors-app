import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Check, X } from 'lucide-react';
import {
  useGetContributionReviewQueue, useReviewBucketContribution,
  getGetContributionReviewQueueQueryKey, getGetBucketContributionsQueryKey, getGetMyContributionsQueryKey,
} from '@workspace/api-client-react';
import type { ContributionSubmission } from '@workspace/api-client-react';
import { photoSrc, statusLabel } from './BucketContributions';
import './contributions.css';
import { FoundingBadge } from './Membership';
import { isFoundingFlag } from '@/hooks/use-membership';

export function ContributionModeration() {
  const queue = useGetContributionReviewQueue({ query: { queryKey: getGetContributionReviewQueueQueryKey(), refetchInterval: 30_000 } });
  const [tab, setTab] = useState<'pending' | 'reviewed'>('pending');
  const all = queue.data || [];
  const pending = all.filter(c => c.status === 'pending');
  const reviewed = all.filter(c => c.status !== 'pending');
  const list = tab === 'pending' ? pending : reviewed;
  return <section className="contrib-admin" data-testid="section-moderation">
    <div className="title-block"><div><div className="eyebrow">MEMBER SUBMISSIONS</div><h1 className="story">Contribution review</h1><p className="intro-copy">Nothing appears publicly until you approve it. Member names and emails are shown only here.</p></div></div>
    <div className="contrib-tabs"><button type="button" className={`small-action ${tab === 'pending' ? 'tab-on' : ''}`} onClick={() => setTab('pending')} data-testid="tab-pending">Pending ({pending.length})</button><button type="button" className={`small-action ${tab === 'reviewed' ? 'tab-on' : ''}`} onClick={() => setTab('reviewed')} data-testid="tab-reviewed">Reviewed ({reviewed.length})</button></div>
    {queue.isLoading ? <div className="loading-grid"><div className="skeleton skeleton-wide" /><div className="skeleton" /></div>
      : queue.isError ? <div className="contrib-alert" role="alert">The review queue could not load. <button className="small-action" type="button" onClick={() => void queue.refetch()}>Try again</button></div>
      : list.length ? <div className="contrib-admin-list">{list.map(c => <ModerationCard key={c.id} item={c} />)}</div>
      : <div className="empty-panel"><h3 className="story">{tab === 'pending' ? 'The queue is clear' : 'No reviewed submissions yet'}</h3><p>{tab === 'pending' ? 'New member submissions will appear here automatically.' : 'Approved and rejected submissions will be listed here.'}</p></div>}
  </section>;
}

function ModerationCard({ item }: { item: ContributionSubmission }) {
  const qc = useQueryClient();
  const review = useReviewBucketContribution();
  const [note, setNote] = useState(item.reviewNote || '');
  const [error, setError] = useState('');
  const decide = async (decision: 'approved' | 'rejected') => {
    setError('');
    try {
      await review.mutateAsync({ id: item.id, data: { decision, ...(note.trim() ? { reviewNote: note.trim() } : {}) } });
      void qc.invalidateQueries({ queryKey: getGetContributionReviewQueueQueryKey() });
      void qc.invalidateQueries({ queryKey: getGetBucketContributionsQueryKey(item.bucketId) });
      void qc.invalidateQueries({ queryKey: getGetMyContributionsQueryKey() });
    } catch { setError(`Could not mark this submission ${decision}. Please try again.`); }
  };
  return <article className="contrib-admin-card surface" data-testid={`card-review-${item.id}`}>
    {item.photoUrl ? <a href={photoSrc(item.photoUrl)} target="_blank" rel="noreferrer" className="contrib-admin-photo"><img src={photoSrc(item.photoUrl)} alt={`Submitted photo for ${item.bucketName}`} /></a> : <div className="contrib-admin-photo contrib-nophoto">No photo</div>}
    <div className="contrib-admin-body">
      <div className="listing-heading"><span className={`contrib-status status-${item.status}`}>{statusLabel[item.status]}</span><span className="listing-date">{new Date(item.createdAt).toLocaleString()}</span></div>
      <h2 className="story">{item.bucketName}</h2>
      <p className="contrib-release">{item.destination} · {item.park}</p>
      <p className="contrib-by">From {item.memberName} <FoundingBadge show={isFoundingFlag(item, 'memberFoundingMember')} compact /> · {item.memberEmail}</p>
      {item.information ? <p className="listing-notes">{item.information}</p> : <p className="contrib-empty">Photo only, no text.</p>}
      <label className="contrib-note-field">Review note (optional, shown to the member)<textarea className="input-night" rows={2} maxLength={1000} value={note} onChange={e => setNote(e.target.value)} disabled={review.isPending || item.status !== 'pending'} data-testid={`input-review-note-${item.id}`} /></label>
      {error && <p className="form-error" role="alert">{error}</p>}
      {item.status === 'pending' && <div className="listing-controls"><button type="button" className="button-gold" disabled={review.isPending} onClick={() => void decide('approved')} data-testid={`button-approve-${item.id}`}><Check size={15} /> Approve</button><button type="button" className="small-action danger-action" disabled={review.isPending} onClick={() => void decide('rejected')} data-testid={`button-reject-${item.id}`}><X size={14} /> Reject</button></div>}
    </div>
  </article>;
}
