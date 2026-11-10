import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Router } from 'wouter';
import { memoryLocation } from 'wouter/memory-location';

const mutateAsync = vi.fn();
const reset = vi.fn();
const useCreateReviewerSession = vi.fn();
vi.mock('@workspace/api-client-react', () => ({ useCreateReviewerSession: (o: unknown) => useCreateReviewerSession(o) }));

const signIn: { status: string; ticket: ReturnType<typeof vi.fn>; finalize: ReturnType<typeof vi.fn> } = { status: 'needs_identifier', ticket: vi.fn(), finalize: vi.fn() };
const signOut = vi.fn();
let userState = { isLoaded: true, isSignedIn: false };
vi.mock('@clerk/react', () => ({
  useSignIn: () => ({ signIn }),
  useUser: () => userState,
  useClerk: () => ({ signOut }),
}));

import { ReviewerSignInPage } from './ReviewerSignInPage';

const PW = 'a-very-long-review-password-123';
function setup() {
  const loc = memoryLocation({ path: '/review-sign-in', record: true });
  render(<Router hook={loc.hook}><ReviewerSignInPage /></Router>);
  return loc;
}
function fill(email = 'reviewer@example.com', pw = PW) {
  fireEvent.change(screen.getByTestId('input-reviewer-email'), { target: { value: email } });
  fireEvent.change(screen.getByTestId('input-reviewer-password'), { target: { value: pw } });
}
const submitBtn = () => screen.getByTestId('button-reviewer-submit') as HTMLButtonElement;

beforeEach(() => {
  userState = { isLoaded: true, isSignedIn: false };
  signIn.status = 'needs_identifier';
  useCreateReviewerSession.mockImplementation(() => ({ mutateAsync, reset }));
  vi.spyOn(Storage.prototype, 'setItem');
});
afterEach(() => { cleanup(); localStorage.clear(); sessionStorage.clear(); });

describe('ReviewerSignInPage', () => {
  it('configures the mutation without caching or retries and disables invalid forms', () => {
    setup();
    expect(useCreateReviewerSession).toHaveBeenCalledWith({
      mutation: { gcTime: 0, retry: false, onError: expect.any(Function) },
    });
    expect(submitBtn().disabled).toBe(true);
    fill('reviewer@example.com', 'short');
    expect(submitBtn().disabled).toBe(true);
    fill('not-an-email', PW);
    expect(submitBtn().disabled).toBe(true);
    fill();
    expect(submitBtn().disabled).toBe(false);
  });

  it('keeps server failures visible and clears the password', async () => {
    mutateAsync.mockRejectedValue({ status: 429, data: { error: 'Too many attempts.' } });
    setup(); fill();
    await act(async () => { fireEvent.click(submitBtn()); });
    expect(screen.getByTestId('text-reviewer-error').textContent).toBe('Too many attempts.');
    expect((screen.getByTestId('input-reviewer-password') as HTMLInputElement).value).toBe('');
    expect(signIn.ticket).not.toHaveBeenCalled();
    expect(reset).toHaveBeenCalled();
  });

  it('activates the expected user then redirects to root without storing secrets', async () => {
    mutateAsync.mockResolvedValue({ ticket: 'tkt', expiresInSeconds: 60, reviewerUserId: 'user_r' });
    signIn.ticket.mockImplementation(async () => { signIn.status = 'complete'; return { error: null }; });
    signIn.finalize.mockImplementation(async ({ navigate }) => { await navigate({ session: { user: { id: 'user_r' } }, decorateUrl: (u: string) => u }); return { error: null }; });
    const loc = setup(); fill();
    await act(async () => { fireEvent.click(submitBtn()); });
    expect(mutateAsync).toHaveBeenCalledWith({ data: { email: 'reviewer@example.com', password: PW } });
    expect(signIn.ticket).toHaveBeenCalledWith({ ticket: 'tkt' });
    await waitFor(() => expect(loc.history).toContain('/'));
    expect(Storage.prototype.setItem).not.toHaveBeenCalled();
    expect(document.cookie).not.toContain('tkt');
    expect(window.location.href).not.toContain(PW);
  });

  it('does not report success for incomplete sign-ins', async () => {
    mutateAsync.mockResolvedValue({ ticket: 'tkt', expiresInSeconds: 60, reviewerUserId: 'user_r' });
    signIn.ticket.mockImplementation(async () => { signIn.status = 'needs_second_factor'; return { error: null }; });
    const loc = setup(); fill();
    await act(async () => { fireEvent.click(submitBtn()); });
    expect(signIn.finalize).not.toHaveBeenCalled();
    expect(screen.getByTestId('text-reviewer-error')).toBeTruthy();
    expect(loc.history).toEqual(['/review-sign-in']);
  });

  it('refuses a session for a different user', async () => {
    mutateAsync.mockResolvedValue({ ticket: 'tkt', expiresInSeconds: 60, reviewerUserId: 'user_r' });
    signIn.ticket.mockImplementation(async () => { signIn.status = 'complete'; return { error: null }; });
    signIn.finalize.mockImplementation(async ({ navigate }) => { await navigate({ session: { user: { id: 'user_other' } }, decorateUrl: (u: string) => u }); return { error: null }; });
    const loc = setup(); fill();
    await act(async () => { fireEvent.click(submitBtn()); });
    expect(screen.getByTestId('text-reviewer-error')).toBeTruthy();
    expect(signOut).toHaveBeenCalled();
    expect(loc.history).toEqual(['/review-sign-in']);
  });

  it('never shows the form or sends credentials while signed in', () => {
    userState = { isLoaded: true, isSignedIn: true };
    setup();
    expect(screen.queryByTestId('form-reviewer-sign-in')).toBeNull();
    expect(screen.getByTestId('link-reviewer-continue-home')).toBeTruthy();
    fireEvent.click(screen.getByTestId('button-reviewer-sign-out'));
    expect(signOut).toHaveBeenCalled();
    expect(mutateAsync).not.toHaveBeenCalled();
  });
});
