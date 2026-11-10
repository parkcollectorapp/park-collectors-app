import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Router } from 'wouter';
import { memoryLocation } from 'wouter/memory-location';
import { ReviewerSignInPage } from './ReviewerSignInPage';

vi.mock('@clerk/react', () => ({
  useUser: () => ({ isLoaded: true, isSignedIn: false }),
  useClerk: () => ({ signOut: vi.fn() }),
  useSignIn: () => ({ signIn: { ticket: vi.fn(), finalize: vi.fn() } }),
}));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('keeps a real generated-hook 401 on the reviewer page instead of invoking the app redirect', async () => {
  const location = memoryLocation({ path: '/review-sign-in', record: true });
  const globalMutationError = vi.fn(() => location.navigate('/sign-in'));
  const client = new QueryClient({
    defaultOptions: { mutations: { onError: globalMutationError, retry: false } },
  });
  vi.stubGlobal('fetch', vi.fn(async () => new Response(
    JSON.stringify({ error: 'The reviewer email or review password is incorrect.' }),
    { status: 401, headers: { 'Content-Type': 'application/json' } },
  )));
  render(<QueryClientProvider client={client}><Router hook={location.hook}>
    <ReviewerSignInPage />
  </Router></QueryClientProvider>);
  fireEvent.change(screen.getByTestId('input-reviewer-email'), {
    target: { value: 'synthetic-reviewer@example.com' },
  });
  fireEvent.change(screen.getByTestId('input-reviewer-password'), {
    target: { value: 'Synthetic-Incorrect-Password-123!' },
  });
  fireEvent.click(screen.getByTestId('button-reviewer-submit'));
  await waitFor(() => expect(screen.getByTestId('text-reviewer-error').textContent)
    .toBe('The reviewer email or review password is incorrect.'));
  expect(globalMutationError).not.toHaveBeenCalled();
  expect(location.history).toEqual(['/review-sign-in']);
  expect(screen.getByTestId('form-reviewer-sign-in')).toBeTruthy();
  expect((screen.getByTestId('input-reviewer-password') as HTMLInputElement).value).toBe('');
  client.clear();
});
