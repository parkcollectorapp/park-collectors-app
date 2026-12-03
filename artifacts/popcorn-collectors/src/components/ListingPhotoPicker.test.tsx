import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vitest';
import type { ListingInput } from '@workspace/api-client-react';
import { ListingPhotoPicker } from './ListingPhotos';

afterEach(cleanup);

it('shows photo tips and lets the seller review each image before submitting', () => {
  const onChange = vi.fn<(patch: Pick<ListingInput, 'photoSource' | 'photoIds'>) => void>();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ListingPhotoPicker photoIds={['photo-one', 'photo-two']} onChange={onChange} onBusy={vi.fn()} />
    </QueryClientProvider>,
  );

  expect(screen.getByText(/well-lit full-item photo, then add close-ups/i)).toBeTruthy();
  expect(screen.getByText('2 of 5 uploaded')).toBeTruthy();
  expect(screen.getByRole('img', { name: 'Large preview of item photo 1' })).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: 'Preview photo 2' }));
  const preview = screen.getByRole('img', { name: 'Large preview of item photo 2' }) as HTMLImageElement;
  expect(preview.src).toContain('/photo-two');
  expect(screen.getByRole('button', { name: 'Preview photo 2' }).getAttribute('aria-pressed')).toBe('true');
});
