import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { blockNotice, catchUpGap, detectGap, initials, mergeMessages, totalUnread } from '@/lib/chat';

const send = vi.fn();
const markRead = vi.fn();
const startConv = vi.fn();
const navigate = vi.fn();
let thread: unknown;
let me: unknown = { id: 'me', isAdmin: false, name: 'Me' };
let updatedAt = 1;
const loadHistory = vi.fn();
const q = (data: unknown) => ({ data, isLoading: false, isError: false, refetch: vi.fn(), dataUpdatedAt: updatedAt });
const m = (fn: unknown) => ({ mutateAsync: fn, isPending: false });
vi.mock('wouter', async orig => ({ ...(await orig<typeof import('wouter')>()), useLocation: () => ['/messages', navigate] }));
vi.mock('@workspace/api-client-react', () => ({
  useGetMyProfile: () => q(me),
  useGetChatConversations: () => q([{ id: 'c1', member: { id: 'b', name: 'Belle Rivera', foundingMember: false }, lastMessage: 'hi', unreadCount: 2, blockedByMe: false, blockedByThem: false, updatedAt: '2024-01-01T00:00:00Z' }]),
  useGetChatThread: () => q(thread),
  useGetChatReports: () => q([{ id: 1, conversationId: 'c1', reporterName: 'Me', memberOneName: 'Me', memberTwoName: 'Belle Rivera', reason: 'rude', createdAt: '2024-01-01T00:00:00Z', messages: [] }]),
  useStartChatConversation: () => m(startConv), useLoadChatHistory: () => m(loadHistory), useSendChatMessage: () => m(send),
  useMarkChatRead: () => m(markRead), useSetChatBlock: () => m(vi.fn()), useReportChatConversation: () => m(vi.fn()),
  getGetChatConversationsQueryKey: () => ['c'], getGetChatThreadQueryKey: (id: string) => ['t', id],
  getGetChatReportsQueryKey: () => ['r'], getGetMyProfileQueryKey: () => ['me'],
}));
vi.mock('@/components/Membership', () => ({ FoundingBadge: () => null }));
const { MessagesPage, MessageButton } = await import('./Messages');
const wrap = (ui: ReactNode) => render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);
const conv = (o = {}) => ({ id: 'c1', member: { id: 'b', name: 'Belle Rivera', foundingMember: false }, lastMessage: null, unreadCount: 0, blockedByMe: false, blockedByThem: false, updatedAt: '2024-01-01T00:00:00Z', ...o });
afterEach(cleanup);

describe('chat helpers', () => {
  it('merges, sums and labels', () => {
    expect(mergeMessages([{ id: 3, senderId: 'a', body: 'c', createdAt: '' }], [{ id: 1, senderId: 'a', body: 'a', createdAt: '' }, { id: 3, senderId: 'a', body: 'c', createdAt: '' }]).map(x => x.id)).toEqual([1, 3]);
    expect(totalUnread([conv({ unreadCount: 2 }), conv({ unreadCount: 3 })] as never)).toBe(5);
    expect(initials('Belle Rivera')).toBe('BR');
    expect(blockNotice({ blockedByMe: false, blockedByThem: true })).toMatch(/not accepting/);
  });
});

describe('messages page', () => {
  it('shows conversations without a collector search section', () => {
    wrap(<MessagesPage />);
    expect(screen.queryByText(/find a collector/i)).toBeNull();
    expect(screen.queryByTestId('input-chat-member-search')).toBeNull();
    expect(screen.getByText('Belle Rivera')).toBeTruthy();
    expect(screen.getByLabelText('2 unread')).toBeTruthy();
    expect(screen.getByText(/start a new one from a member profile or marketplace listing/i)).toBeTruthy();
  });
  it('lists conversations with unread, sends with stable nonce and keeps draft on failure', async () => {
    thread = { conversation: conv(), messages: [{ id: 7, senderId: 'b', body: 'Hello there', createdAt: '2024-01-01T00:00:00Z' }], hasMore: false };
    send.mockRejectedValue(new Error('x'));
    markRead.mockResolvedValue({ success: true });
    wrap(<MessagesPage conversationId="c1" />);
    expect(screen.getByLabelText('2 unread')).toBeTruthy();
    expect(screen.getByText('Hello there')).toBeTruthy();
    await waitFor(() => expect(markRead).toHaveBeenCalledWith({ id: 'c1', data: { throughId: 7 } }));
    fireEvent.change(screen.getByTestId('input-chat-message'), { target: { value: 'Trade?' } });
    fireEvent.click(screen.getByTestId('button-send'));
    await screen.findByRole('alert');
    expect((screen.getByTestId('input-chat-message') as HTMLTextAreaElement).value).toBe('Trade?');
    fireEvent.click(screen.getByTestId('button-send'));
    await waitFor(() => expect(send).toHaveBeenCalledTimes(2));
    expect(send.mock.calls[0][0].data.clientNonce).toBe(send.mock.calls[1][0].data.clientNonce);
    expect(screen.queryByTestId('panel-chat-reports')).toBeNull();
  });
  it('disables sending when blocked by them, with no unblock option', () => {
    thread = { conversation: conv({ blockedByThem: true }), messages: [], hasMore: false };
    wrap(<MessagesPage conversationId="c1" />);
    expect((screen.getByTestId('input-chat-message') as HTMLTextAreaElement).disabled).toBe(true);
    expect(screen.queryByTestId('button-unblock')).toBeNull();
    expect(screen.getByTestId('text-blocked')).toBeTruthy();
  });
  it('report dialog explains owner sharing; owner sees reports', () => {
    me = { id: 'me', isAdmin: true, name: 'Me' };
    thread = { conversation: conv(), messages: [], hasMore: false };
    wrap(<MessagesPage conversationId="c1" />);
    expect(screen.getByTestId('panel-chat-reports')).toBeTruthy();
    fireEvent.click(screen.getByTestId('button-report'));
    expect(screen.getByText(/shares this whole conversation/)).toBeTruthy();
    me = { id: 'me', isAdmin: false, name: 'Me' };
  });
  it('message button starts conversation then navigates, hidden for self', async () => {
    startConv.mockResolvedValue({ id: 'c9' });
    wrap(<MessageButton memberId="b" label="Message Seller" testId="go" />);
    fireEvent.click(screen.getByTestId('go'));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/messages/c9'));
    expect(startConv).toHaveBeenCalledWith({ data: { memberId: 'b' } });
    cleanup();
    wrap(<MessageButton memberId="me" testId="self" />);
    expect(screen.queryByTestId('self')).toBeNull();
  });
});

const msg = (id: number) => ({ id, senderId: 'b', body: `m${id}`, createdAt: '2024-01-01T00:00:00Z' });
describe('polling gap catch-up', () => {
  it('detects a fresh batch beyond the existing window and pages back until known', async () => {
    expect(detectGap(11, [msg(100), msg(101)], true)).toEqual({ after: 11, before: 100 });
    expect(detectGap(11, [msg(11), msg(12)], true)).toBeNull();
    const load = vi.fn(async (before: number) => before === 100 ? { messages: [msg(60), msg(99)], hasMore: true } : { messages: [msg(11), msg(12)], hasMore: true });
    const res = await catchUpGap({ after: 11, before: 100 }, load);
    expect(res.messages.map(x => x.id).sort((a, b) => a - b)).toEqual([12, 60, 99]);
    expect(res.remaining).toBeNull();
  });
  it('leaves a bounded remaining gap loadable', async () => {
    let n = 1000;
    const res = await catchUpGap({ after: 1, before: n }, async () => { n -= 2; return { messages: [msg(n), msg(n + 1)], hasMore: true }; }, 2);
    expect(res.remaining).toEqual({ after: 1, before: 996 });
  });
  it('keeps earlier loaded pages and fills the middle after a big jump', async () => {
    markRead.mockResolvedValue({ success: true });
    updatedAt = 1;
    thread = { conversation: conv(), messages: [msg(10), msg(11)], hasMore: true };
    loadHistory.mockImplementation(async ({ data }: { data: { before: number } }) =>
      data.before === 10 ? { conversation: conv(), messages: [msg(5), msg(6)], hasMore: false }
      : data.before === 100 ? { conversation: conv(), messages: [msg(60), msg(99)], hasMore: true }
      : { conversation: conv(), messages: [msg(11), msg(12)], hasMore: true });
    const view = wrap(<MessagesPage conversationId="c1" />);
    fireEvent.click(screen.getByTestId('button-load-older'));
    await screen.findByTestId('message-5');
    updatedAt = 2;
    thread = { conversation: conv(), messages: [msg(100), msg(101)], hasMore: true };
    view.rerender(<QueryClientProvider client={new QueryClient()}><MessagesPage conversationId="c1" /></QueryClientProvider>);
    await screen.findByTestId('message-60');
    for (const id of [5, 6, 10, 11, 12, 60, 99, 100, 101]) expect(screen.getByTestId(`message-${id}`)).toBeTruthy();
    expect(screen.queryByTestId('chat-gap')).toBeNull();
    await waitFor(() => expect(markRead).toHaveBeenLastCalledWith({ id: 'c1', data: { throughId: 101 } }));
    updatedAt = 1;
  });
});
