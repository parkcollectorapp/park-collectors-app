import type { Listing } from '@workspace/api-client-react';

export type ReviewState = 'pending' | 'approved' | 'rejected';
/** Missing review status is treated as pending: never show unconfirmed listings publicly. */
export const reviewState = (l: Pick<Listing, 'reviewStatus'>): ReviewState => l.reviewStatus ?? 'pending';
export const isApproved = (l: Pick<Listing, 'reviewStatus'>) => reviewState(l) === 'approved';
const sellerPhotoRuleStartedAt = Date.parse('2026-11-13T03:42:26.000Z');
/** Preserve approved pre-rule catalog photos; newer listings need seller-uploaded photos. */
export const isPublicListing = (l: Listing) =>
  isApproved(l) && (l.status ?? 'listed') === 'listed' &&
  (l.photoUrls?.length ?? 0) > 0 &&
  (l.photoSource === 'upload' || Date.parse(l.createdAt) < sellerPhotoRuleStartedAt);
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
