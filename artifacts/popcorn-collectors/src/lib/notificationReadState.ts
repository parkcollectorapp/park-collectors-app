import {
  getGetMemberNotificationInboxQueryKey, getGetMemberNotificationUnreadCountQueryKey,
  useGetMemberNotificationUnreadCount, useMarkMemberNotificationRead, useMarkAllMemberNotificationsRead,
} from '@workspace/api-client-react';
import { useQueryClient } from '@tanstack/react-query';

export function useNotificationUnread(memberId?: string) {
  const result = useGetMemberNotificationUnreadCount({ query: {
    queryKey: [...getGetMemberNotificationUnreadCountQueryKey(), memberId],
    enabled: Boolean(memberId), staleTime: 0, refetchInterval: 15_000,
    refetchIntervalInBackground: false, refetchOnWindowFocus: 'always', retry: false,
  } });
  return memberId && !result.isError ? result.data?.unreadCount : undefined;
}

export function useNotificationReadActions(memberId?: string) {
  const qc = useQueryClient();
  const refresh = async () => {
    // Invalidate all paginated inbox entries, including other mounted links.
    await Promise.all([
      qc.invalidateQueries({ queryKey: getGetMemberNotificationInboxQueryKey() }),
      qc.invalidateQueries({ queryKey: getGetMemberNotificationUnreadCountQueryKey() }),
    ]);
  };
  const one = useMarkMemberNotificationRead({ mutation: { onSuccess: refresh } });
  const all = useMarkAllMemberNotificationsRead({ mutation: { onSuccess: refresh } });
  return {
    markRead: async (id: string) => {
      if (!memberId) throw new Error('Sign in to read notifications.');
      await one.mutateAsync({ id });
    },
    markAllRead: async () => {
      if (!memberId) throw new Error('Sign in to read notifications.');
      await all.mutateAsync();
    },
    pending: one.isPending || all.isPending,
  };
}
