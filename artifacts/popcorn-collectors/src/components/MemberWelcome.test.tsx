import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemberWelcome } from './MemberWelcome';

const mocks = vi.hoisted(() => ({
  message: null as string | null,
  mutate: vi.fn(),
  setQueryData: vi.fn(),
  onSuccess: undefined as undefined | ((value: unknown) => void),
}));
vi.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({ setQueryData: mocks.setQueryData }) }));
vi.mock('@workspace/api-client-react', () => ({
  getGetMemberWelcomeQueryKey: () => ['/api/collectors/welcome'],
  useGetMemberWelcome: () => ({ data: { subject: 'Welcome to Disney Popcorn Bucket Collectors!', message: mocks.message } }),
  useDismissMemberWelcome: (options: { mutation: { onSuccess: (value: unknown) => void } }) => {
    mocks.onSuccess = options.mutation.onSuccess;
    return { mutate: mocks.mutate, isPending: false };
  },
}));
afterEach(() => { cleanup(); vi.clearAllMocks(); });
describe('Member welcome', () => {
  it('shows nothing for existing or dismissed members', () => {
    mocks.message = null;
    const { container } = render(<MemberWelcome memberId="fixture" />);
    expect(container.innerHTML).toBe('');
  });
  it('renders the exact server message and saves dismissal to the member-scoped cache', () => {
    mocks.message = 'Hi Alex, welcome!\n\n— Jeremy, Here We Go Vacations';
    render(<MemberWelcome memberId="fixture" />);
    expect(screen.getByRole('heading').textContent).toBe('Welcome to Disney Popcorn Bucket Collectors!');
    expect(screen.getByText(/Hi Alex/).textContent).toBe(mocks.message);
    fireEvent.click(screen.getByRole('button', { name: 'Thanks, let’s collect!' }));
    expect(mocks.mutate).toHaveBeenCalledOnce();
    const dismissed = { subject: 'Welcome to Disney Popcorn Bucket Collectors!', message: null };
    mocks.onSuccess?.(dismissed);
    expect(mocks.setQueryData).toHaveBeenCalledWith(['/api/collectors/welcome', 'fixture'], dismissed);
  });
});
