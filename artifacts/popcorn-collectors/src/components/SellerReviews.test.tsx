import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

const mutate = vi.fn();
const reviewsState: { data?: unknown; isLoading: boolean; isError: boolean; refetch: () => void } = { isLoading: false, isError: false, refetch: vi.fn() };
const getReviews = vi.fn((_id: string, _p: { page: number }) => reviewsState);
vi.mock('@workspace/api-client-react', () => ({
  useSubmitSellerReview: () => ({ mutate, isPending: false }),
  useGetSellerReviews: (id: string, p: { page: number }) => getReviews(id, p),
  getGetSellerReviewsQueryKey: (id: string, p?: object) => [`/api/collectors/sellers/${id}/reviews`, ...(p ? [p] : [])],
  getGetMarketplaceOrdersQueryKey: () => ['/api/collectors/marketplace/orders'],
}));
import { BuyerSellerReview, SellerFeedback } from './SellerReviews';

const order = (o: object = {}) => ({ id: 'o1', buyerId: 'b', sellerId: 's', sellerName: 'Sally', buyerName: 'Ben', canReview: true, review: null, ...o }) as never;
const wrap = (ui: ReactNode) => render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);
afterEach(cleanup);
beforeEach(() => { mutate.mockReset(); getReviews.mockClear(); });

describe('BuyerSellerReview', () => {
  it('shows form only for eligible actual buyer', () => {
    wrap(<BuyerSellerReview order={order()} meId="b" />);
    expect(screen.getByText('Please leave seller feedback')).toBeTruthy();
    cleanup();
    wrap(<BuyerSellerReview order={order()} meId="x" />);
    expect(screen.queryByTestId('form-review-o1')).toBeNull();
    cleanup();
    wrap(<BuyerSellerReview order={order({ canReview: false })} meId="b" />);
    expect(screen.queryByTestId('form-review-o1')).toBeNull();
  });
  it('requires a star and limits comment', () => {
    wrap(<BuyerSellerReview order={order()} meId="b" />);
    const btn = screen.getByTestId('button-submit-review-o1') as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    fireEvent.click(screen.getByLabelText('4 stars'));
    expect(btn.disabled).toBe(false);
    fireEvent.change(screen.getByTestId('input-review-comment-o1'), { target: { value: 'x'.repeat(2001) } });
    expect(btn.disabled).toBe(true);
  });
  it('submits and shows returned review immediately', () => {
    mutate.mockImplementation((_v, o) => o.onSuccess({ id: 'r1', rating: 5, comment: 'Great', reviewerName: 'Ben', createdAt: '2025-01-02T00:00:00Z', isAutomatic: false }));
    wrap(<BuyerSellerReview order={order()} meId="b" />);
    fireEvent.click(screen.getByLabelText('5 stars'));
    fireEvent.change(screen.getByTestId('input-review-comment-o1'), { target: { value: ' Great ' } });
    fireEvent.click(screen.getByTestId('button-submit-review-o1'));
    expect(mutate.mock.calls[0][0]).toEqual({ id: 'o1', data: { rating: 5, comment: 'Great' } });
    expect(screen.getByTestId('review-done-o1').textContent).toContain('Great');
  });
  it('keeps draft on error', () => {
    mutate.mockImplementation((_v, o) => o.onError({ status: 409, data: { error: 'Already reviewed' } }));
    wrap(<BuyerSellerReview order={order()} meId="b" />);
    fireEvent.click(screen.getByLabelText('3 stars'));
    fireEvent.change(screen.getByTestId('input-review-comment-o1'), { target: { value: 'draft' } });
    fireEvent.click(screen.getByTestId('button-submit-review-o1'));
    expect(screen.getByRole('alert').textContent).toBe('Already reviewed');
    expect((screen.getByTestId('input-review-comment-o1') as HTMLTextAreaElement).value).toBe('draft');
    expect(screen.getByTestId('button-submit-review-o1').textContent).toBe('Try again');
  });
  it('shows server review read-only to buyer and seller', () => {
    const review = { id: 'r', rating: 4, comment: 'Nice', reviewerName: 'Ben', createdAt: '2025-01-01T00:00:00Z', isAutomatic: false };
    wrap(<BuyerSellerReview order={order({ canReview: false, review })} meId="s" />);
    expect(screen.getByTestId('review-done-o1').textContent).toContain('Nice');
    expect(screen.queryByTestId('form-review-o1')).toBeNull();
  });
  it('labels no-response five-star feedback as automatic rather than buyer-written', () => {
    const review = { id: 'auto', rating: 5, comment: '', reviewerName: 'Automatic feedback',
      createdAt: '2025-01-02T00:00:00Z', isAutomatic: true };
    wrap(<BuyerSellerReview order={order({ canReview: false, review })} meId="b" />);
    expect(screen.getByText('AUTOMATIC SELLER FEEDBACK')).toBeTruthy();
    expect(screen.getByText(/not a buyer-written review/)).toBeTruthy();
    expect(screen.queryByTestId('form-review-o1')).toBeNull();
  });
});

describe('SellerFeedback', () => {
  it('shows empty state without fake stars', () => {
    reviewsState.data = { averageRating: null, reviewCount: 0, reviews: [], page: 1, hasMore: false };
    wrap(<SellerFeedback sellerId="s" />);
    expect(screen.getByTestId('text-no-reviews').textContent).toBe('No seller reviews yet.');
    expect(screen.queryByRole('img')).toBeNull();
  });
  it('shows summary, plain text, and paginates', () => {
    reviewsState.data = { averageRating: 4.25, reviewCount: 21, reviews: [{ id: 'r1', rating: 4, comment: '<b>bold</b>', reviewerName: 'Ann', createdAt: '2025-01-01T00:00:00Z', isAutomatic: false }], page: 1, hasMore: true };
    wrap(<SellerFeedback sellerId="s" />);
    expect(screen.getByTestId('text-review-summary').textContent).toContain('4.3');
    expect(screen.getByTestId('text-review-summary').textContent).toContain('21 feedback entries');
    expect(screen.getByText('<b>bold</b>')).toBeTruthy();
    act(() => { fireEvent.click(screen.getByTestId('button-reviews-next')); });
    expect(getReviews).toHaveBeenLastCalledWith('s', { page: 2 });
  });
  it('marks automatic ratings in the public seller feedback list', () => {
    reviewsState.data = { averageRating: 5, reviewCount: 1, reviews: [{
      id: 'auto', rating: 5, comment: '', reviewerName: 'Automatic feedback',
      createdAt: '2025-01-01T00:00:00Z', isAutomatic: true,
    }], page: 1, hasMore: false };
    wrap(<SellerFeedback sellerId="s" />);
    expect(screen.getByTestId('row-review-auto').textContent).toContain('Automatic feedback');
    expect(screen.getByText(/no buyer review or delivery issue/)).toBeTruthy();
  });
  it('error offers retry', () => {
    const refetch = vi.fn();
    reviewsState.data = undefined; reviewsState.isError = true; reviewsState.refetch = refetch;
    wrap(<SellerFeedback sellerId="s" />);
    fireEvent.click(screen.getByTestId('button-feedback-retry'));
    expect(refetch).toHaveBeenCalled();
    reviewsState.isError = false;
  });
});
