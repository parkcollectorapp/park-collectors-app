import type { Listing } from '@workspace/api-client-react';

export type ReviewState = 'pending' | 'approved' | 'rejected';
/** Missing review status is treated as pending: never show unconfirmed listings publicly. */
export const reviewState = (l: Pick<Listing, 'reviewStatus'>): ReviewState => l.reviewStatus ?? 'pending';
export const isApproved = (l: Pick<Listing, 'reviewStatus'>) => reviewState(l) === 'approved';
/** Public marketplace: approved and still listed (sold/reserved history kept by existing views). */
export const isPublicListing = (l: Listing) => isApproved(l) && (l.status ?? 'listed') === 'listed';
export const reviewLabel: Record<ReviewState, string> = { pending: 'Awaiting approval', approved: 'Approved', rejected: 'Changes needed' };

export function splitForShopper(listings: Listing[], meId?: string) {
  const publicListings = listings.filter(isPublicListing);
  const mine = listings.filter(l => l.memberId === meId && (l.status ?? 'listed') === 'listed' && !isApproved(l));
  return {
    publicListings,
    awaiting: mine.filter(l => reviewState(l) === 'pending'),
    changesNeeded: mine.filter(l => reviewState(l) === 'rejected'),
  };
}
