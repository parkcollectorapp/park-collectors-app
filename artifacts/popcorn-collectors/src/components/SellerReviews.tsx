import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { Star } from 'lucide-react';
import {
  useSubmitSellerReview, useGetSellerReviews, getGetSellerReviewsQueryKey, getGetMarketplaceOrdersQueryKey,
} from '@workspace/api-client-react';
import type { MarketplaceOrder, SellerReview } from '@workspace/api-client-react';
import { apiFailure } from '@/components/CollectorProfileGate';
import './seller-reviews.css';

export const MAX_COMMENT = 2000;
const reviewsKeyRoot = (sellerId: string) => getGetSellerReviewsQueryKey(sellerId)[0];

export function Stars({ rating, size = 15, label }: { rating: number; size?: number; label?: string }) {
  return <span className="sr-stars" role="img" aria-label={label ?? `${rating} out of 5 stars`}>
    {[1, 2, 3, 4, 5].map(v => <Star key={v} size={size} aria-hidden="true" className={v <= Math.round(rating) ? 'on' : ''} fill={v <= Math.round(rating) ? 'currentColor' : 'none'} />)}
  </span>;
}

function ReviewView({ review, title, testId }: { review: SellerReview; title: string; testId: string }) {
  return <div className="sr-done" data-testid={testId}>
    <div className="eyebrow">{title}</div>
    <Stars rating={review.rating} />
    {review.comment && <p className="sr-comment">{review.comment}</p>}
    {review.isAutomatic && <p className="sr-auto-note">This 5-star rating was generated automatically after 24 hours without a buyer review or delivery issue. It is not a buyer-written review.</p>}
    <p className="sr-meta">{review.isAutomatic ? 'Automatic feedback' : review.reviewerName} · {new Date(review.createdAt).toLocaleDateString()}</p>
  </div>;
}

export function BuyerSellerReview({ order, meId }: { order: MarketplaceOrder; meId?: string }) {
  const qc = useQueryClient();
  const submit = useSubmitSellerReview();
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [error, setError] = useState('');
  const [local, setLocal] = useState<SellerReview | null>(null);
  const isBuyer = !!meId && order.buyerId === meId;
  const isSeller = !!meId && order.sellerId === meId;
  const review = local ?? order.review ?? null;
  if (review && (isBuyer || isSeller)) return <ReviewView review={review} testId={`review-done-${order.id}`} title={review.isAutomatic ? 'AUTOMATIC SELLER FEEDBACK' : isBuyer ? (local ? 'THANK YOU — FEEDBACK SAVED' : 'YOUR SELLER FEEDBACK') : 'BUYER FEEDBACK'} />;
  if (!isBuyer || order.canReview !== true) return null;
  const tooLong = comment.length > MAX_COMMENT;
  const invalid = rating < 1 || rating > 5 || tooLong;
  const send = (e: FormEvent) => {
    e.preventDefault();
    if (invalid || submit.isPending) return;
    setError('');
    const trimmed = comment.trim();
    submit.mutate({ id: order.id, data: trimmed ? { rating, comment: trimmed } : { rating } }, {
      onSuccess: r => {
        setLocal(r);
        qc.setQueryData<MarketplaceOrder[]>(getGetMarketplaceOrdersQueryKey(),
          old => old?.map(item => item.id === order.id ? { ...item, review: r, canReview: false } : item));
        void qc.invalidateQueries({ queryKey: getGetMarketplaceOrdersQueryKey() });
        void qc.invalidateQueries({ predicate: q => q.queryKey[0] === reviewsKeyRoot(order.sellerId) });
      },
      onError: err => {
        const f = apiFailure(err);
        setError(f.data?.error ?? (f.status === 409 ? 'Feedback could not be saved for this order. Refresh to check its status.' : 'Your feedback could not be sent. Your draft is kept — please try again.'));
      },
    });
  };
  return <form className="sr-form" onSubmit={send} data-testid={`form-review-${order.id}`} aria-labelledby={`sr-title-${order.id}`}>
    <div className="eyebrow">DELIVERED</div>
    <h4 className="story" id={`sr-title-${order.id}`}>Please leave seller feedback</h4>
    <p className="sr-auto-note">If you do not leave feedback or report a delivery issue within 24 hours of recorded delivery, the app adds a clearly labeled automatic 5-star rating after seller payout.</p>
    <fieldset className="sr-pick">
      <legend>Rate {order.sellerName}</legend>
      {[1, 2, 3, 4, 5].map(v => <label key={v} className={v <= rating ? 'on' : ''}>
        <input type="radio" name={`rating-${order.id}`} value={v} checked={rating === v} onChange={() => setRating(v)} aria-label={`${v} star${v > 1 ? 's' : ''}`} data-testid={`radio-rating-${v}`} />
        <Star size={24} aria-hidden="true" fill={v <= rating ? 'currentColor' : 'none'} />
      </label>)}
    </fieldset>
    <label className="sr-text">Comment (optional)
      <textarea className="input-night" rows={3} value={comment} onChange={e => setComment(e.target.value)} aria-invalid={tooLong} data-testid={`input-review-comment-${order.id}`} />
    </label>
    <span className={`sr-count ${tooLong ? 'over' : ''}`} aria-live="polite">{comment.length}/{MAX_COMMENT}</span>
    {error && <p className="form-error" role="alert" data-testid={`error-review-${order.id}`}>{error}</p>}
    <button className="button-gold" disabled={invalid || submit.isPending} data-testid={`button-submit-review-${order.id}`}>{submit.isPending ? 'Sending…' : error ? 'Try again' : 'Submit feedback'}</button>
  </form>;
}

const reviewQueryOpts = (sellerId: string, page: number) => ({ query: { queryKey: getGetSellerReviewsQueryKey(sellerId, { page }), enabled: !!sellerId, staleTime: 30_000, refetchInterval: 30_000 } });

export function SellerFeedback({ sellerId }: { sellerId: string }) {
  const [page, setPage] = useState(1);
  useEffect(() => { setPage(1); }, [sellerId]);
  const { data, isLoading, isError, refetch } = useGetSellerReviews(sellerId, { page }, reviewQueryOpts(sellerId, page));
  return <section className="sr-panel surface" id="seller-feedback" aria-labelledby="sr-panel-title" data-testid="section-seller-feedback">
    <div className="eyebrow">MARKETPLACE TRUST</div>
    <h2 className="story" id="sr-panel-title">Seller feedback</h2>
    {isLoading ? <div role="status" aria-label="Loading seller feedback" className="loading-grid"><div className="skeleton" /></div>
      : isError || !data ? <div className="empty-panel"><p role="alert">Seller feedback could not be loaded.</p><button className="button-quiet" onClick={() => void refetch()} data-testid="button-feedback-retry">Try again</button></div>
      : data.reviewCount === 0 ? <p className="sr-empty" data-testid="text-no-reviews">No seller reviews yet.</p>
      : <>
        <p className="sr-summary" data-testid="text-review-summary">{data.averageRating != null && <><strong>{data.averageRating.toFixed(1)}</strong><Stars rating={data.averageRating} label={`Average ${data.averageRating.toFixed(1)} out of 5`} /></>}<span>{data.reviewCount} feedback {data.reviewCount === 1 ? 'entry' : 'entries'} from delivered purchases</span></p>
        <ul className="sr-list">{data.reviews.map(r => <li key={r.id} data-testid={`row-review-${r.id}`}><Stars rating={r.rating} />{r.comment && <p className="sr-comment">{r.comment}</p>}
          {r.isAutomatic && <p className="sr-auto-note">Automatic 5-star rating · no buyer review or delivery issue was recorded within 24 hours.</p>}
          <p className="sr-meta">{r.isAutomatic ? 'Automatic feedback' : r.reviewerName} · {new Date(r.createdAt).toLocaleDateString()}</p></li>)}</ul>
        {(page > 1 || data.hasMore) && <nav className="sr-pager" aria-label="Feedback pages">
          <button className="button-quiet" disabled={page <= 1} onClick={() => setPage(p => Math.max(1, p - 1))} data-testid="button-reviews-prev">Previous</button>
          <span>Page {page}</span>
          <button className="button-quiet" disabled={!data.hasMore} onClick={() => setPage(p => p + 1)} data-testid="button-reviews-next">Next</button>
        </nav>}
      </>}
  </section>;
}

export function SellerRatingSummary({ sellerId }: { sellerId: string }) {
  const { data } = useGetSellerReviews(sellerId, { page: 1 }, reviewQueryOpts(sellerId, 1));
  if (!data) return null;
  return <Link href={`/members/${sellerId}#seller-feedback`} className="sr-chip" data-testid={`link-seller-rating-${sellerId}`}>
    {data.reviewCount > 0 && data.averageRating != null ? <><Star size={12} fill="currentColor" aria-hidden="true" />{data.averageRating.toFixed(1)} · {data.reviewCount} {data.reviewCount === 1 ? 'rating' : 'ratings'}</> : 'No seller reviews yet'}
  </Link>;
}
