import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useNotificationReadActions, useNotificationUnread } from './notificationReadState';

const mocks = vi.hoisted(() => ({
  count: vi.fn(), one: vi.fn(), all: vi.fn(), invalidate: vi.fn(),
}));
vi.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({ invalidateQueries: mocks.invalidate }) }));
vi.mock('@workspace/api-client-react', () => ({
  getGetMemberNotificationUnreadCountQueryKey: () => ['/unread'],
  getGetMemberNotificationInboxQueryKey: () => ['/inbox'],
  useGetMemberNotificationUnreadCount: mocks.count,
  useMarkMemberNotificationRead: ({ mutation }: { mutation: { onSuccess: () => Promise<void> } }) => ({
    isPending: false, mutateAsync: async (data: unknown) => { await mocks.one(data); await mutation.onSuccess(); },
  }),
  useMarkAllMemberNotificationsRead: ({ mutation }: { mutation: { onSuccess: () => Promise<void> } }) => ({
    isPending: false, mutateAsync: async () => { await mocks.all(); await mutation.onSuccess(); },
  }),
}));
beforeEach(() => { vi.clearAllMocks(); mocks.count.mockReturnValue({ data: { unreadCount: 4 }, isError: false }); });
afterEach(cleanup);

it('refreshes across sessions by polling and focus, uses recipient-specific keys, and disables signed-out queries', () => {
  const view=renderHook(({id})=>useNotificationUnread(id), {initialProps:{id:'alice' as string|undefined}});
  expect(view.result.current).toBe(4);
  const first=mocks.count.mock.calls.at(-1)![0].query;
  expect(first.queryKey).toEqual(['/unread','alice']);
  expect(first.refetchInterval).toBe(15000);
  expect(first.refetchOnWindowFocus).toBe('always');
  expect(first.staleTime).toBe(0);
  expect(first.refetchIntervalInBackground).toBe(false);
  view.rerender({id:'bob'});
  expect(mocks.count.mock.calls.at(-1)![0].query.queryKey).toEqual(['/unread','bob']);
  view.rerender({id:undefined});
  expect(view.result.current).toBeUndefined();
  expect(mocks.count.mock.calls.at(-1)![0].query.enabled).toBe(false);
});
it('does not display stale count as current when a refresh fails',()=>{
  mocks.count.mockReturnValue({data:{unreadCount:4},isError:true});
  expect(renderHook(()=>useNotificationUnread('alice')).result.current).toBeUndefined();
});
it('both read actions refresh every page and existing count link without deleting cached history',async()=>{
  const {result}=renderHook(()=>useNotificationReadActions('alice'));
  await result.current.markRead('event-1');
  expect(mocks.one).toHaveBeenCalledWith({id:'event-1'});
  expect(mocks.invalidate).toHaveBeenCalledWith({queryKey:['/inbox']});
  expect(mocks.invalidate).toHaveBeenCalledWith({queryKey:['/unread']});
  await result.current.markAllRead();
  expect(mocks.all).toHaveBeenCalledOnce();
  expect(mocks.invalidate).toHaveBeenCalledTimes(4);
});
it('failed saves leave read state alone and signed-out actions never mutate',async()=>{
  mocks.one.mockRejectedValueOnce(new Error('unavailable'));
  const {result}=renderHook(()=>useNotificationReadActions('alice'));
  await expect(result.current.markRead('event-1')).rejects.toThrow('unavailable');
  expect(mocks.invalidate).not.toHaveBeenCalled();
  const signedOut=renderHook(()=>useNotificationReadActions()).result;
  await expect(signedOut.current.markRead('event-1')).rejects.toThrow('Sign in');
  await expect(signedOut.current.markAllRead()).rejects.toThrow('Sign in');
  expect(mocks.one).toHaveBeenCalledTimes(1);
  expect(mocks.all).not.toHaveBeenCalled();
});
