import { useMutation, useQuery, type QueryClient } from '@tanstack/react-query';

export type MembershipStatus = {
  profileCount: number;
  freeYearSpotsLeft: number;
  freeYearLimit: number;
  monthlyPrice: string;
  checkoutAvailable: boolean;
  catalogCount?: number;
  plans?: {
    monthly: { available: boolean; price: string; trialDays: number };
    annual: { available: boolean; price: string; term: string };
    threeYear: { available: boolean; price: string; term: string };
  };
};

export type MembershipPlan = 'monthly' | 'annual' | 'three_year';
export type MembershipState = 'free_year' | 'active' | 'pending_subscription' | 'paused';

export type MyMembership = {
  lifetimeFree?: boolean;
  paidAccessUntil?: string | null;
  paidPlan?: 'annual' | 'three_year' | null;
  freeAccessUntil: string | null;
  memberNumber: number;
  state: MembershipState;
  hasAccess: boolean;
  checkoutAvailable: boolean;
  hasSubscription: boolean;
};

export class MembershipError extends Error {
  status: number;
  data?: { error?: string };
  constructor(status: number, data?: { error?: string }) {
    super(data?.error ?? `Request failed (${status})`);
    this.status = status;
    this.data = data;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    credentials: 'include',
    ...init,
    headers: { Accept: 'application/json', ...(init?.body ? { 'Content-Type': 'application/json' } : {}), ...init?.headers },
  });
  let data: unknown = null;
  try { data = await response.json(); } catch { data = null; }
  if (!response.ok) throw new MembershipError(response.status, (data ?? undefined) as { error?: string } | undefined);
  return data as T;
}

export const membershipStatusKey = ['/api/membership/status'] as const;
export const myMembershipKey = ['/api/membership/me'] as const;

export function useMembershipStatus({ enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: membershipStatusKey,
    queryFn: ({ signal }) => request<MembershipStatus>('/api/membership/status', { signal }),
    enabled,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });
}

export function useMyMembership({ enabled }: { enabled: boolean }) {
  return useQuery({
    queryKey: myMembershipKey,
    queryFn: ({ signal }) => request<MyMembership>('/api/membership/me', { signal }),
    enabled,
    refetchInterval: 45_000,
    refetchOnWindowFocus: true,
    retry: (attempt, error) => (error instanceof MembershipError ? error.status >= 500 : true) && attempt < 2,
  });
}

export function useStartCheckout() {
  return useMutation({ mutationFn: (plan: MembershipPlan) => request<{ url: string }>('/api/membership/checkout', { method: 'POST', body: JSON.stringify({ plan }) }) });
}

export function useVerifyCheckout() {
  return useMutation({ mutationFn: (sessionId: string) => request<MyMembership>('/api/membership/verify', { method: 'POST', body: JSON.stringify({ sessionId }) }) });
}

export function useOpenPortal() {
  return useMutation({ mutationFn: () => request<{ url: string }>('/api/membership/portal', { method: 'POST', body: '{}' }) });
}

/** Drop every member-only cached record (catalog, shelf, listings, members) while keeping the profile. */
export function clearMemberCaches(qc: QueryClient) {
  qc.removeQueries({
    predicate: query => {
      const key = String(query.queryKey[0] ?? '');
      return key.startsWith('/api/collectors') && key !== '/api/collectors/me';
    },
  });
}

export function isFoundingFlag(record: unknown, field: 'foundingMember' | 'sellerFoundingMember' | 'memberFoundingMember' = 'foundingMember') {
  const currentField = { foundingMember: 'freeYearMember', sellerFoundingMember: 'sellerFreeYearMember', memberFoundingMember: 'memberFreeYearMember' }[field];
  return Boolean(record && typeof record === 'object' && (record as Record<string, unknown>)[currentField] === true);
}
