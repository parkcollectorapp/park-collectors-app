import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Bucket } from '@workspace/api-client-react';
import { BucketContributions } from './BucketContributions';

const { submit } = vi.hoisted(() => ({ submit: vi.fn().mockResolvedValue({}) }));
vi.mock('@workspace/api-client-react', () => ({
  useGetBucketContributions: () => ({ data: [] }),
  useGetMyContributions: () => ({ data: [] }),
  useSubmitBucketContribution: () => ({ mutateAsync: submit }),
  useRequestContributionUpload: () => ({}),
  getGetBucketContributionsQueryKey: () => ['contributions'],
  getGetMyContributionsQueryKey: () => ['my-contributions'],
  getGetContributionReviewQueueQueryKey: () => ['review'],
}));
afterEach(() => { cleanup(); submit.mockClear(); });

function show(signedIn = true, releases: Bucket['releases'] = []) {
  render(<QueryClientProvider client={new QueryClient()}>
    <BucketContributions bucket={{ id: '367', name: 'Mickey Train Light-Up', releases } as unknown as Bucket} signedIn={signedIn} />
  </QueryClientProvider>);
}

it('submits every collector memory field through owner review and clears only on success', async () => {
  show();
  for (const [label, value] of [
    ['Date Acquired', '2026-11-07'],
    ['Purchased At', 'Magic Kingdom'],
    ['Price Paid', '$35.00'],
    ['Who Was With You', 'My family'],
    ["Favorite Mickey's Very Merry Christmas Party Memory", 'Watching the parade'],
  ]) fireEvent.change(screen.getByLabelText(label), { target: { value } });
  fireEvent.click(screen.getByRole('button', { name: 'Send for review' }));
  await waitFor(() => expect(submit).toHaveBeenCalledWith({
    id: '367',
    data: { information: "Collector's Memory\nDate Acquired: 2026-11-07\nPurchased At: Magic Kingdom\nPrice Paid: $35.00\nWho Was With You: My family\nFavorite Mickey's Very Merry Christmas Party Memory: Watching the parade" },
  }));
  await waitFor(() => expect((screen.getByLabelText('Purchased At') as HTMLInputElement).value).toBe(''));
  expect(screen.getByRole('status').textContent).toContain('waiting for the owner');
});

it('keeps entered memories when submission fails', async () => {
  submit.mockRejectedValueOnce(new Error('Unavailable'));
  show();
  fireEvent.change(screen.getByLabelText('Who Was With You'), { target: { value: 'My family' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send for review' }));
  await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('could not send'));
  expect((screen.getByLabelText('Who Was With You') as HTMLInputElement).value).toBe('My family');
});

it('does not offer the memory submission form to logged-out visitors', () => {
  show(false);
  expect(screen.queryByLabelText('Date Acquired')).toBeNull();
});

it('submits regional history notes to the surviving bucket without losing the chosen region', async () => {
  show(true, [
    { id: '367', destination: 'Disneyland Resort', park: 'Disneyland Park', year: 2026 },
    { id: '367-wdw', destination: 'Walt Disney World', park: 'Magic Kingdom', year: 2026 },
  ] as Bucket['releases']);
  fireEvent.change(screen.getByLabelText('Park release'), { target: { value: '367-wdw' } });
  fireEvent.change(screen.getByLabelText('Information'), { target: { value: 'Party visit' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send for review' }));
  await waitFor(() => expect(submit).toHaveBeenCalledWith({
    id: '367', data: { information: 'Park release: Walt Disney World · Magic Kingdom\n\nParty visit' },
  }));
});
