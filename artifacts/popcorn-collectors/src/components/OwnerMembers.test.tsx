import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useGetMemberSignInHelp, useGetOwnerMembers, useUpdateOwnerMember, useSyncMySignInEmail } from '@workspace/api-client-react';
import { OwnerMembers, AccountSecurity } from './OwnerMembers';

const securityMocks = vi.hoisted(() => ({ open: vi.fn() }));
vi.mock('@clerk/react', () => ({
  useClerk: () => ({ openUserProfile: securityMocks.open }),
  useUser: () => ({ user: { primaryEmailAddress: { emailAddress: 'verified@example.test', verification: { status: 'verified' } } } }),
}));
vi.mock('@workspace/api-client-react', () => ({
  getGetOwnerMembersQueryKey: () => ['/owner-members'], getGetAdminStatsQueryKey: () => ['/stats'], getGetMembersQueryKey: () => ['/members'],
  getGetMemberQueryKey: (id: string) => ['/member', id], getGetMyProfileQueryKey: () => ['/me'], getGetMemberSignInHelpQueryKey: (id: string) => ['/help', id],
  useGetOwnerMembers: vi.fn(), useUpdateOwnerMember: vi.fn(), useGetMemberSignInHelp: vi.fn(),
  useSyncMySignInEmail: vi.fn(),
}));

const base = { id: 'm1', name: 'Rosa Vela', email: 'rosa@example.test', phone: '555-0101', memberType: 'Collector' as const, joinedAt: '2025-04-02T00:00:00Z', isAdmin: false, suspended: false, suspensionReason: '', version: 'v1' };
const owner = { ...base, id: 'o1', name: 'Owner Park', email: 'owner@example.test', isAdmin: true, version: 'v9' };
let members = [base, owner];
let mutate = vi.fn();
const refetch = vi.fn(async () => ({}));

function setup() {
  vi.mocked(useGetOwnerMembers).mockImplementation(() => ({ data: members, isLoading: false, isError: false, refetch }) as never);
  vi.mocked(useUpdateOwnerMember).mockImplementation(() => ({ mutate, isPending: false }) as never);
  const qc = new QueryClient();
  return render(<QueryClientProvider client={qc}><OwnerMembers ownerId="o1" /></QueryClientProvider>);
}
beforeEach(() => { members = [base, owner]; mutate = vi.fn(); });
afterEach(() => cleanup());

describe('OwnerMembers', () => {
  it('opens verified member security settings and syncs email without accepting a browser-supplied address', async () => {
    const sync = vi.fn((_data, callbacks) => callbacks.onSuccess({ email: 'verified@example.test' }));
    vi.mocked(useSyncMySignInEmail).mockReturnValue({ mutate: sync, isPending: false, isError: false } as never);
    render(<QueryClientProvider client={new QueryClient()}><AccountSecurity /></QueryClientProvider>);
    await waitFor(() => expect(sync).toHaveBeenCalledTimes(1));
    expect(sync.mock.calls[0][0]).toBeUndefined();
    fireEvent.click(screen.getByTestId('button-open-security'));
    expect(securityMocks.open).toHaveBeenCalled();
  });
  it('searches and shows Reseller label for Disney Shopper', () => {
    members = [{ ...base, memberType: 'Disney Shopper' as never }, owner];
    setup();
    expect(screen.getByText(/Reseller/)).toBeTruthy();
    fireEvent.change(screen.getByTestId('input-search-members'), { target: { value: 'owner@' } });
    expect(screen.queryByTestId('row-member-m1')).toBeNull();
  });

  it('saves edits with version and shows saved values on reopen', async () => {
    mutate.mockImplementation((vars, opts) => { members = [{ ...base, ...vars.data, version: 'v2' }, owner]; opts.onSuccess(members[0]); });
    const view = setup();
    fireEvent.click(screen.getByTestId('button-edit-member-m1'));
    fireEvent.change(screen.getByTestId('input-member-name'), { target: { value: 'Rosa V.' } });
    fireEvent.click(screen.getByTestId('button-save-member'));
    expect(mutate.mock.calls[0][0]).toEqual({ id: 'm1', data: { name: 'Rosa V.', phone: '555-0101', memberType: 'Collector', suspended: false, suspensionReason: '', version: 'v1' } });
    expect(screen.getByTestId('status-owner-members').textContent).toContain('Rosa V.');
    view.rerender(view.container.firstChild ? <QueryClientProvider client={new QueryClient()}><OwnerMembers ownerId="o1" /></QueryClientProvider> : <></>);
    fireEvent.click(screen.getByTestId('button-edit-member-m1'));
    expect((screen.getByTestId('input-member-name') as HTMLInputElement).value).toBe('Rosa V.');
  });

  it('reports 409 conflicts and requires reloading before saving', async () => {
    mutate.mockImplementation((_v, opts) => opts.onError({ status: 409 }));
    setup();
    fireEvent.click(screen.getByTestId('button-edit-member-m1'));
    fireEvent.click(screen.getByTestId('button-save-member'));
    expect(screen.getByTestId('text-editor-error').textContent).toMatch(/Load the latest/);
    expect((screen.getByTestId('button-save-member') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByTestId('button-reload-latest'));
    await waitFor(() => expect(refetch).toHaveBeenCalled());
  });

  it('requires a reason and confirmation before suspending', () => {
    setup();
    fireEvent.click(screen.getByTestId('button-edit-member-m1'));
    fireEvent.click(screen.getByTestId('checkbox-suspended'));
    fireEvent.change(screen.getByTestId('input-suspension-reason'), { target: { value: 'Repeated non-payment' } });
    fireEvent.click(screen.getByTestId('button-save-member'));
    expect(mutate).not.toHaveBeenCalled();
    const confirm = screen.getByTestId('confirm-suspension').textContent || '';
    expect(confirm).toMatch(/blocks this member/);
    expect(confirm).toMatch(/does not delete their collection/);
    expect(confirm).toMatch(/does not refund or cancel/);
    fireEvent.click(screen.getByTestId('button-confirm-suspend'));
    expect(mutate.mock.calls[0][0].data).toMatchObject({ suspended: true, suspensionReason: 'Repeated non-payment' });
  });

  it('protects the owner account from suspension', () => {
    setup();
    fireEvent.click(screen.getByTestId('button-edit-member-o1'));
    expect(screen.getByTestId('text-protected-account')).toBeTruthy();
    expect(screen.queryByTestId('checkbox-suspended')).toBeNull();
  });

  it('copies sign-in assistance with app links and no password', async () => {
    const writeText = vi.fn(async (_t: string) => undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    vi.mocked(useGetMemberSignInHelp).mockReturnValue({ data: { email: 'rosa@example.test', passwordEnabled: true, instructions: 'Use your verified email to sign in.' }, isLoading: false, isError: false, refetch: vi.fn() } as never);
    setup();
    fireEvent.click(screen.getByTestId('button-signin-help-m1'));
    expect(screen.getByTestId('dialog-signin-help').textContent).toMatch(/no password reset is triggered/);
    fireEvent.click(screen.getByTestId('button-copy-instructions'));
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    const text = writeText.mock.calls[0][0] as string;
    expect(text).toContain(`${window.location.origin}/sign-in`);
    expect(text).toContain(`${window.location.origin}/account`);
    expect(text).not.toMatch(/password:/i);
    expect(screen.getByTestId('link-mailto-draft').getAttribute('href')).toMatch(/^mailto:rosa%40example\.test\?/);
  });

  it('shows sign-in help errors', () => {
    vi.mocked(useGetMemberSignInHelp).mockReturnValue({ data: undefined, isLoading: false, isError: true, error: { data: { error: 'No verified email' } }, refetch: vi.fn() } as never);
    setup();
    fireEvent.click(screen.getByTestId('button-signin-help-m1'));
    expect(screen.getByTestId('text-help-error').textContent).toBe('No verified email');
  });
});
