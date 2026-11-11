import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '@workspace/api-client-react';
import { AccountNotifications } from './AccountNotifications';
import { urlBase64ToUint8Array } from '@/lib/memberPush';
vi.mock('../lib/notificationReadState', () => ({ useNotificationUnread: () => 3 }));

vi.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({ setQueryData: vi.fn() }) }));
vi.mock('@workspace/api-client-react', () => ({
  getGetMemberNotificationSettingsQueryKey: () => ['n'], getGetMyProfileQueryKey: () => ['p'],
  useGetMemberNotificationSettings: vi.fn(), useGetMyProfile: vi.fn(),
  useUpdateMemberNotificationSettings: vi.fn(), useSubscribeMemberPush: vi.fn(), useUnsubscribeMemberPush: vi.fn(),
}));

const m = api as unknown as Record<string, ReturnType<typeof vi.fn>>;
let subscribeAsync: ReturnType<typeof vi.fn>; let unsubscribeAsync: ReturnType<typeof vi.fn>; let updateMutate: ReturnType<typeof vi.fn>;
let current: { endpoint: string; toJSON: () => unknown; unsubscribe: ReturnType<typeof vi.fn> } | null;
let permission: NotificationPermission;
let ownerAck = true;
const fakeSub = () => ({ endpoint: 'https://push.example/1', toJSON: () => ({ endpoint: 'https://push.example/1', keys: { p256dh: 'p', auth: 'a' } }), unsubscribe: vi.fn(async () => { current = null; return true; }) });

function installBrowser() {
  permission = 'default'; current = null; ownerAck = true;
  const pushManager = { getSubscription: vi.fn(async () => current), subscribe: vi.fn(async () => { current = fakeSub(); return current; }) };
  const worker = { postMessage: vi.fn((_msg: unknown, ports: MessagePort[]) => ports[0].postMessage({ ok: ownerAck })) };
  const reg = { pushManager, active: worker };
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { register: vi.fn(async () => reg), ready: Promise.resolve(reg), getRegistration: vi.fn(async () => reg) } });
  (window as unknown as Record<string, unknown>).PushManager = function PushManager() {};
  const N = { get permission() { return permission; }, requestPermission: vi.fn(async (): Promise<NotificationPermission> => { permission = 'granted'; return permission; }) };
  (window as unknown as Record<string, unknown>).Notification = N;
  (globalThis as unknown as Record<string, unknown>).Notification = N;
  return { pushManager, N };
}

beforeEach(() => {
  subscribeAsync = vi.fn(async () => ({ success: true })); unsubscribeAsync = vi.fn(async () => ({ success: true })); updateMutate = vi.fn();
  m.useGetMemberNotificationSettings.mockReturnValue({ isLoading: false, isError: false, data: { emailMessages: true, pushPublicKey: 'AQAB' }, refetch: vi.fn() });
  m.useGetMyProfile.mockReturnValue({ data: { id: 'member-1' } });
  m.useUpdateMemberNotificationSettings.mockReturnValue({ mutate: updateMutate, isPending: false });
  m.useSubscribeMemberPush.mockReturnValue({ mutateAsync: subscribeAsync });
  m.useUnsubscribeMemberPush.mockReturnValue({ mutateAsync: unsubscribeAsync });
});
afterEach(() => cleanup());

describe('AccountNotifications', () => {
  it('shows email default on, transaction emails locked, and never requests permission on load', async () => {
    const { N } = installBrowser();
    render(<AccountNotifications />);
    expect((screen.getByTestId('switch-email-messages') as HTMLInputElement).checked).toBe(true);
    expect(screen.getByTestId('status-transaction-emails').textContent).toBe('Always on');
    await screen.findByTestId('button-enable-push');
    expect(N.requestPermission).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('switch-email-messages'));
    expect(updateMutate).toHaveBeenCalledWith({ data: { emailMessages: false } }, expect.anything());
  });

  it('only shows enabled after permission, PushManager and server POST succeed', async () => {
    installBrowser();
    render(<AccountNotifications />);
    fireEvent.click(await screen.findByTestId('button-enable-push'));
    await screen.findByTestId('button-disable-push');
    expect(subscribeAsync).toHaveBeenCalledWith({ data: { endpoint: 'https://push.example/1', keys: { p256dh: 'p', auth: 'a' } } });
  });

  it('cleans up a newly created browser subscription when the server POST fails', async () => {
    installBrowser();
    subscribeAsync.mockRejectedValue(new Error('500'));
    render(<AccountNotifications />);
    fireEvent.click(await screen.findByTestId('button-enable-push'));
    await screen.findByTestId('text-push-error');
    expect(current).toBeNull();
    expect(screen.queryByTestId('button-disable-push')).toBeNull();
  });

  it('disables with server removal and native unsubscribe', async () => {
    installBrowser(); permission = 'granted'; current = fakeSub();
    const sub = current;
    render(<AccountNotifications />);
    fireEvent.click(await screen.findByTestId('button-disable-push'));
    await screen.findByTestId('button-enable-push');
    expect(unsubscribeAsync).toHaveBeenCalledWith({ data: { endpoint: 'https://push.example/1' } });
    expect(sub.unsubscribe).toHaveBeenCalled();
  });

  it('reports denied permission honestly', async () => {
    installBrowser(); permission = 'denied';
    render(<AccountNotifications />);
    await waitFor(() => expect(screen.getByTestId('status-push').textContent).toContain('blocked'));
    expect(screen.queryByTestId('button-enable-push')).toBeNull();
  });

  it('does not show ON for an existing native subscription when the server POST fails', async () => {
    installBrowser(); permission = 'granted'; current = fakeSub();
    const sub = current;
    subscribeAsync.mockRejectedValue(new Error('500'));
    render(<AccountNotifications />);
    await screen.findByTestId('button-enable-push');
    expect(screen.getByTestId('text-push-error')).toBeTruthy();
    expect(screen.queryByTestId('button-disable-push')).toBeNull();
    expect(sub.unsubscribe).not.toHaveBeenCalled();
  });

  it('does not show ON when the worker fails to persist the owner', async () => {
    installBrowser(); permission = 'granted'; current = fakeSub(); ownerAck = false;
    render(<AccountNotifications />);
    await screen.findByTestId('button-enable-push');
    expect(subscribeAsync).not.toHaveBeenCalled();
    expect(screen.queryByTestId('button-disable-push')).toBeNull();
  });

  it('enable: denied permission creates nothing and shows blocked', async () => {
    const { N, pushManager } = installBrowser();
    N.requestPermission.mockImplementation(async () => { permission = 'denied'; return permission; });
    render(<AccountNotifications />);
    fireEvent.click(await screen.findByTestId('button-enable-push'));
    await waitFor(() => expect(screen.getByTestId('status-push').textContent).toContain('blocked'));
    expect(pushManager.subscribe).not.toHaveBeenCalled();
    expect(subscribeAsync).not.toHaveBeenCalled();
  });

  it('stops when permission resolves after unmount: no owner post, no subscribe, no member save', async () => {
    const { N, pushManager } = installBrowser();
    let resolvePermission: (p: NotificationPermission) => void = () => undefined;
    N.requestPermission.mockImplementation(() => new Promise<NotificationPermission>(r => { resolvePermission = v => { permission = v; r(v); }; }));
    const view = render(<AccountNotifications />);
    fireEvent.click(await screen.findByTestId('button-enable-push'));
    const worker = (await navigator.serviceWorker.getRegistration())!.active as unknown as { postMessage: ReturnType<typeof vi.fn> };
    view.unmount();
    resolvePermission('granted');
    await new Promise(r => setTimeout(r, 20));
    expect(worker.postMessage).not.toHaveBeenCalled();
    expect(pushManager.subscribe).not.toHaveBeenCalled();
    expect(subscribeAsync).not.toHaveBeenCalled();
  });

  it('decodes VAPID keys', () => { expect(Array.from(urlBase64ToUint8Array('AQAB'))).toEqual([1, 0, 1]); });
});
