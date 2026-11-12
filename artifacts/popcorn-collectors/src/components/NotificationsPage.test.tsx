import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '@workspace/api-client-react';
import { NotificationsPage, safeInternalPath } from './NotificationsPage';

vi.mock('@workspace/api-client-react', () => ({
  getGetMemberNotificationInboxQueryKey: (p?: unknown) => ['/inbox', ...(p ? [p] : [])],
  useGetMemberNotificationInbox: vi.fn(),
}));
const hook = (api as unknown as Record<string, ReturnType<typeof vi.fn>>).useGetMemberNotificationInbox;
const refetch = vi.fn();
const readActions = vi.hoisted(() => ({ markRead: vi.fn(), markAllRead: vi.fn(), pending: false }));
vi.mock('../lib/notificationReadState', () => ({
  useNotificationUnread: () => 2, useNotificationReadActions: () => readActions,
}));
const item = (id: string, url = '/messages') => ({ id, kind: 'message', title: 'Title ' + id, body: 'Body', url, createdAt: '2025-03-04T10:00:00Z', readAt: null });

beforeEach(() => { refetch.mockReset(); hook.mockReset(); readActions.markRead.mockReset(); readActions.markAllRead.mockReset(); readActions.pending=false; });
afterEach(cleanup);

describe('NotificationsPage', () => {
  it('disables query without member', () => {
    hook.mockReturnValue({ isLoading: true, refetch });
    render(<NotificationsPage />);
    expect(hook.mock.calls[0][1].query.enabled).toBe(false);
    expect(screen.getByTestId('loading-notifications')).toBeTruthy();
  });
  it('member-scoped key, offset, settings link', () => {
    hook.mockReturnValue({ isLoading: false, data: { items: [item('a'), item('b', 'https://evil.com')], total: 2 }, refetch });
    render(<NotificationsPage memberId="m1" />);
    const [params, opts] = hook.mock.calls[0];
    expect(params).toEqual({ offset: 0, status: 'unread' });
    expect(opts.query.queryKey).toContain('m1');
    expect(opts.query.enabled).toBe(true);
    expect(screen.getByTestId('link-notification-a').getAttribute('href')).toBe('/messages');
    expect(screen.queryByTestId('link-notification-b')).toBeNull();
    expect(screen.getByTestId('link-notification-settings').getAttribute('href')).toBe('/account?section=notifications');
    expect(screen.getByTestId('text-notification-date-a').getAttribute('datetime')).toBe('2025-03-04T10:00:00Z');
  });
  it('error retry', () => {
    hook.mockReturnValue({ isLoading: false, isError: true, refetch });
    render(<NotificationsPage memberId="m1" />);
    fireEvent.click(screen.getByTestId('button-retry-notifications'));
    expect(refetch).toHaveBeenCalled();
  });
  it('empty state', () => {
    hook.mockReturnValue({ isLoading: false, data: { items: [], total: 0 }, refetch });
    render(<NotificationsPage memberId="m1" />);
    expect(screen.getByTestId('empty-notifications')).toBeTruthy();
  });
  it('paginates to older', () => {
    hook.mockReturnValue({ isLoading: false, data: { items: [item('a')], total: 45 }, refetch });
    render(<NotificationsPage memberId="m1" />);
    fireEvent.click(screen.getByTestId('button-older-page'));
    expect(hook.mock.calls.at(-1)![0]).toEqual({ offset: 30, status: 'unread' });
  });
  it('safeInternalPath', () => {
    expect(safeInternalPath('/listings/5?x=1')).toBe('/listings/5?x=1');
    for (const u of ['//evil.com', 'javascript:alert(1)', 'https://x.com', '/\\evil.com', 'rel']) expect(safeInternalPath(u)).toBeNull();
  });
  it('moves a successfully read alert into the read box and preserves it after remount', async () => {
    let savedRead = false;
    hook.mockImplementation((params) => ({
      data: { items: (params.status === 'read') === savedRead ? [{...item('a'), readAt: savedRead ? '2026-11-12T12:00:00Z' : null}] : [], total: (params.status === 'read') === savedRead ? 1 : 0 },
      refetch,
    }));
    readActions.markRead.mockImplementation(async () => { savedRead = true; });
    const view = render(<NotificationsPage memberId="m1" />);
    fireEvent.click(screen.getByRole('button', { name: 'Mark Title a read' }));
    await vi.waitFor(() => expect(savedRead).toBe(true));
    view.rerender(<NotificationsPage memberId="m1" />);
    expect(screen.queryByTestId('card-notification-a')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Read box' }));
    expect(screen.getByTestId('card-notification-a')).toBeTruthy();
    expect(screen.queryByRole('button', {name: 'Mark Title a read'})).toBeNull();
    view.unmount();
    render(<NotificationsPage memberId="m1" />);
    expect(screen.queryByTestId('card-notification-a')).toBeNull();
    fireEvent.click(screen.getByRole('button', {name: 'Read box'}));
    expect(screen.getByTestId('card-notification-a')).toBeTruthy();
  });
  it('does not mark the list read merely by loading; offers individual and all-read controls', async () => {
    hook.mockReturnValue({ data: { items: [item('a'), { ...item('b'), readAt: '2026-11-11T12:00:00Z' }], total: 2 }, refetch });
    render(<NotificationsPage memberId="m1" />);
    expect(readActions.markRead).not.toHaveBeenCalled();
    expect(screen.getByText('Unread')).toBeTruthy();
    expect(screen.getByText('Read')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Mark Title a read' }));
    expect(readActions.markRead).toHaveBeenCalledWith('a');
    expect(screen.queryByRole('button', { name: 'Mark Title b read' })).toBeNull();
    fireEvent.click(screen.getByTestId('button-mark-all-read'));
    expect(readActions.markAllRead).toHaveBeenCalledOnce();
  });
  it('marks an opened alert read and shows failures without deleting history', async () => {
    readActions.markRead.mockRejectedValue(new Error('outage'));
    hook.mockReturnValue({ data: { items: [item('a')], total: 1 }, refetch });
    render(<NotificationsPage memberId="m1" />);
    fireEvent.click(screen.getByTestId('link-notification-a'));
    expect(readActions.markRead).toHaveBeenCalledWith('a');
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByTestId('card-notification-a')).toBeTruthy();
  });
  it('shows bulk failures and disables duplicate actions while saving', async () => {
    readActions.markAllRead.mockRejectedValue(new Error('outage'));
    hook.mockReturnValue({ data: { items: [item('a')], total: 1 }, refetch });
    const view=render(<NotificationsPage memberId="m1" />);
    fireEvent.click(screen.getByTestId('button-mark-all-read'));
    expect(await screen.findByRole('alert')).toBeTruthy();
    readActions.pending=true;
    view.rerender(<NotificationsPage memberId="m1" />);
    expect((screen.getByTestId('button-mark-all-read') as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', {name:'Mark Title a read'}) as HTMLButtonElement).disabled).toBe(true);
  });
});
