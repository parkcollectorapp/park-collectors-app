import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Check, RefreshCw, X } from 'lucide-react';
import {
  useGetListings, useReviewListing, getGetListingsQueryKey, getGetMyShelfQueryKey, getGetAdminStatsQueryKey,
} from '@workspace/api-client-react';
import type { Listing } from '@workspace/api-client-react';
import { apiFailure } from '@/components/CollectorProfileGate';
import { ListingPhotos } from '@/components/ListingPhotos';
import { categoryLabel, listingDisplayTitle } from '@/lib/listingCategories';
import { reviewLabel, reviewState } from '@/lib/listingReview';
import './listing-moderation.css';

const money = (n: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n);

export function ListingModeration() {
  const q = useGetListings({ query: { queryKey: getGetListingsQueryKey(), refetchInterval: 30_000 } });
  const [tab, setTab] = useState<'pending' | 'rejected'>('pending');
  const [notice, setNotice] = useState('');
  const reviewable = (q.data || []).filter(l => (l.status ?? 'listed') === 'listed');
  const pending = reviewable.filter(l => reviewState(l) === 'pending');
  const rejected = reviewable.filter(l => reviewState(l) === 'rejected');
  const list = tab === 'pending' ? pending : rejected;
  return <section className="contrib-admin listing-moderation" data-testid="section-listing-moderation">
    <div className="title-block"><div><div className="eyebrow">MARKETPLACE REVIEW</div><h2 className="story">Listing approvals</h2><p className="intro-copy">New and edited listings stay hidden from shoppers until you approve them. Checks for new submissions every 30 seconds.</p></div></div>
    <div className="contrib-tabs"><button type="button" className={`small-action ${tab === 'pending' ? 'tab-on' : ''}`} onClick={() => setTab('pending')} data-testid="tab-listings-pending">Awaiting approval ({pending.length})</button><button type="button" className={`small-action ${tab === 'rejected' ? 'tab-on' : ''}`} onClick={() => setTab('rejected')} data-testid="tab-listings-rejected">Changes requested ({rejected.length})</button></div>
    {notice && <p className="review-success" role="status" data-testid="status-listing-review-feedback">{notice}</p>}
    {q.isLoading ? <div className="loading-grid" aria-label="Loading"><div className="skeleton skeleton-wide" /><div className="skeleton" /></div>
      : q.isError ? <div className="contrib-alert" role="alert">The listing queue could not load. <button className="small-action" type="button" onClick={() => void q.refetch()}>Try again</button></div>
      : list.length ? <div className="contrib-admin-list">{list.map(l => <ListingReviewCard key={`${l.id}-${l.reviewVersion ?? 0}`} item={l} onReviewed={setNotice} />)}</div>
      : <div className="empty-panel"><h3 className="story">{tab === 'pending' ? 'No listings waiting' : 'No listings sent back'}</h3><p>{tab === 'pending' ? 'New and edited listings will appear here automatically.' : 'Listings you ask sellers to change are kept here until they resubmit.'}</p></div>}
  </section>;
}

export function ListingReviewCard({ item, onReviewed }: { item: Listing; onReviewed?: (notice: string) => void }) {
  const qc = useQueryClient();
  const review = useReviewListing();
  const [note, setNote] = useState('');
  const [result, setResult] = useState<{ kind: 'ok' | 'error' | 'stale'; text: string } | null>(null);
  const state = reviewState(item);
  const refresh = () => { for (const queryKey of [getGetListingsQueryKey(), getGetMyShelfQueryKey(), getGetAdminStatsQueryKey()]) void qc.invalidateQueries({ queryKey }); };
  const decide = (decision: 'approve' | 'reject') => {
    if (state !== 'pending') return;
    if (decision === 'reject' && !note.trim()) { setResult({ kind: 'error', text: 'Add a note so the seller knows what to change.' }); return; }
    setResult(null);
    review.mutate({ id: item.id, data: { decision, version: item.reviewVersion ?? 1, ...(note.trim() ? { note: note.trim() } : {}) } }, {
      onSuccess: () => {
        const text = decision === 'approve' ? 'Approved. The listing is now visible to shoppers.' : 'Sent back to the seller with your note.';
        setResult({ kind: 'ok', text });
        onReviewed?.(`${listingDisplayTitle(item)}: ${text}`);
        refresh();
      },
      onError: e => {
        const f = apiFailure(e);
        if (f.status === 409) { setResult({ kind: 'stale', text: 'The seller changed this listing after you opened it. The queue has been refreshed; review the latest version.' }); refresh(); }
        else setResult({ kind: 'error', text: f.data?.error || 'The review could not be saved. Please try again.' });
      },
    });
  };
  const done = result?.kind === 'ok';
  return <article className="contrib-card surface listing-review-card" data-testid={`card-review-listing-${item.id}`}>
    <div className="listing-heading"><span className={`review-pill review-${state}`} data-testid={`status-listing-review-${item.id}`}>{reviewLabel[state]}</span><span className="listing-category">{categoryLabel(item)}</span><span className="listing-type">{item.type}</span><span className="listing-date">{new Date(item.createdAt).toLocaleDateString()}</span></div>
    <ListingPhotos listing={item} />
    <h3 className="story" data-testid={`text-review-title-${item.id}`}>{listingDisplayTitle(item)}</h3>
    {item.listingTitle && item.listingTitle !== item.bucketName && <p className="listing-catalog-reference listing-by">Catalog item: {item.bucketName}</p>}
    <dl className="review-facts">
      <div><dt>Seller</dt><dd data-testid={`text-review-seller-${item.id}`}>{item.memberName}</dd></div>
      <div><dt>Condition</dt><dd>{item.condition || 'Not described'}</dd></div>
      <div><dt>Price</dt><dd data-testid={`text-review-price-${item.id}`}>{item.type === 'trade' || item.price == null ? 'Trade only' : money(item.price)}</dd></div>
      <div><dt>Version</dt><dd>{item.reviewVersion ?? 1}</dd></div>
    </dl>
    {item.notes && <p className="listing-notes">{item.notes}</p>}
    {state === 'rejected' && item.reviewNote && <p className="review-copy">Previous note: {item.reviewNote}</p>}
    {state === 'rejected' && <p className="review-copy">Waiting for the seller to edit and resubmit before another review.</p>}
    {!done && state === 'pending' && <>
      <label className="review-note-field">Note to seller (required to reject)<textarea className="input-night" rows={2} maxLength={2000} value={note} onChange={e => setNote(e.target.value)} data-testid={`input-review-note-${item.id}`} /></label>
      <div className="order-actions">
        <button type="button" className="button-gold" disabled={review.isPending} onClick={() => decide('approve')} data-testid={`button-approve-listing-${item.id}`}><Check size={14} />{review.isPending && review.variables?.data.decision === 'approve' ? 'Approving…' : 'Approve'}</button>
        <button type="button" className="small-action danger-action" disabled={review.isPending} onClick={() => decide('reject')} data-testid={`button-reject-listing-${item.id}`}><X size={14} />{review.isPending && review.variables?.data.decision === 'reject' ? 'Sending…' : 'Request changes'}</button>
      </div>
    </>}
    {result && <p className={result.kind === 'ok' ? 'review-success' : 'form-error'} role={result.kind === 'ok' ? 'status' : 'alert'} data-testid={`status-review-result-${item.id}`}>{result.kind === 'stale' && <RefreshCw size={13} aria-hidden="true" />} {result.text}</p>}
  </article>;
}
