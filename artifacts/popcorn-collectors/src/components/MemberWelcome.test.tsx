import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemberWelcome } from './MemberWelcome';

const mocks = vi.hoisted(() => ({
  message: null as string | null,
  mutate: vi.fn(),
  setQueryData: vi.fn(),
  onSuccess: undefined as undefined | ((value: unknown) => void),
  onError: undefined as undefined | (() => void),
  setLocation: vi.fn(),
  loading: false,
  failed: false,
  refetch: vi.fn(),
}));
vi.mock('wouter', () => ({useLocation: () => ['/account', mocks.setLocation]}));
// The rich tour and platform tabs have their own component tests. Keep these
// tests focused on the persisted welcome gate and routing.
vi.mock('./WelcomeGuide', () => ({
  WelcomeGuide: ({welcomeMessage,onContinue,isSaving,error}: import('./WelcomeGuide').WelcomeGuideProps) =>
    <section><p>{welcomeMessage}</p>{error && <p role="alert">{error}</p>}
      <button onClick={onContinue} disabled={isSaving}>Finish tour &amp; open the app</button></section>,
}));
vi.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({ setQueryData: mocks.setQueryData }) }));
vi.mock('@workspace/api-client-react', () => ({
  getGetMemberWelcomeQueryKey: () => ['/api/collectors/welcome'],
  useGetMemberWelcome: () => ({ data: mocks.failed || mocks.loading ? undefined : { subject: 'Welcome to Disney Popcorn Bucket Collectors!', message: mocks.message },
    isLoading: mocks.loading, isError: mocks.failed, refetch: mocks.refetch }),
  useDismissMemberWelcome: (options: { mutation: { onSuccess: (value: unknown) => void; onError:()=>void } }) => {
    mocks.onSuccess = options.mutation.onSuccess;
    mocks.onError = options.mutation.onError;
    return { mutate: mocks.mutate, isPending: false };
  },
}));
afterEach(() => { cleanup(); vi.clearAllMocks(); });
beforeEach(() => {mocks.message = null; mocks.failed = false; mocks.loading = false;});
describe('Member welcome', () => {
  it('shows nothing for existing or dismissed members', () => {
    mocks.message = null;
    render(<MemberWelcome memberId="fixture"><p>Catalog contents</p></MemberWelcome>);
    expect(screen.getByText('Catalog contents')).toBeTruthy();
    expect(mocks.setLocation).not.toHaveBeenCalled();
  });
  it('renders the exact server message and saves dismissal to the member-scoped cache', () => {
    mocks.message = 'Hi Alex, welcome!\n\n— Jeremy, Here We Go Vacations';
    render(<MemberWelcome memberId="fixture"><p>Catalog contents</p></MemberWelcome>);
    expect(screen.queryByText('Catalog contents')).toBeNull();
    expect(mocks.setLocation).toHaveBeenCalledWith('/welcome', {replace:true});
    expect(screen.getByText(/Hi Alex/).textContent).toBe(mocks.message);
    fireEvent.click(screen.getByRole('button', { name: 'Finish tour & open the app' }));
    expect(mocks.mutate).toHaveBeenCalledOnce();
    const dismissed = { subject: 'Welcome to Disney Popcorn Bucket Collectors!', message: null };
    mocks.onSuccess?.(dismissed);
    expect(mocks.setQueryData).toHaveBeenCalledWith(['/api/collectors/welcome', 'fixture'], dismissed);
    expect(mocks.setLocation).toHaveBeenLastCalledWith('/', {replace:true});
  });
  it('does not flash member content while the welcome status loads, and offers retry on failure', () => {
    mocks.loading = true;
    const view = render(<MemberWelcome memberId="fixture"><p>Catalog contents</p></MemberWelcome>);
    expect(screen.queryByText('Catalog contents')).toBeNull();
    expect(screen.getByRole('status')).toBeTruthy();
    mocks.loading = false; mocks.failed = true;
    view.rerender(<MemberWelcome memberId="fixture"><p>Catalog contents</p></MemberWelcome>);
    expect(screen.queryByText('Catalog contents')).toBeNull();
    fireEvent.click(screen.getByRole('button', {name:'Try again'}));
    expect(mocks.refetch).toHaveBeenCalledOnce();
  });
  it('keeps the guide open and surfaces an error if completion cannot be saved', () => {
    mocks.message = 'Hi Alex, welcome!';
    mocks.mutate.mockImplementation(() => mocks.onError?.());
    render(<MemberWelcome memberId="fixture"><p>Catalog contents</p></MemberWelcome>);
    fireEvent.click(screen.getByRole('button', {name:'Finish tour & open the app'}));
    expect(screen.getByRole('alert').textContent).toContain('could not be saved');
    expect(mocks.setQueryData).not.toHaveBeenCalled();
    expect(screen.queryByText('Catalog contents')).toBeNull();
  });
});
