import { AlertTriangle, Clock, ShieldCheck } from 'lucide-react';
import type { Listing } from '@workspace/api-client-react';
import { reviewLabel, reviewState } from '@/lib/listingReview';

export function ListingReviewStatus({ listing }: { listing: Listing }) {
  if ((listing.status ?? 'listed') !== 'listed') return null;
  const state = reviewState(listing);
  const Icon = state === 'approved' ? ShieldCheck : state === 'rejected' ? AlertTriangle : Clock;
  return <div className={`listing-review review-${state}`} data-testid={`status-review-${listing.id}`}>
    <span className="review-pill"><Icon size={13} aria-hidden="true" />{reviewLabel[state]}</span>
    {state === 'pending' && <span className="review-copy">Only you and the owner can see this until it is approved.</span>}
    {state === 'rejected' && <span className="review-copy" data-testid={`text-review-note-${listing.id}`}>{listing.reviewNote ? `Owner note: ${listing.reviewNote}` : 'The owner asked for changes.'} Edit this listing to resubmit it.</span>}
  </div>;
}
