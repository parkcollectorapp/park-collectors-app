import { useUser } from '@clerk/react';
import { Link } from 'wouter';
import { ArrowRight, Trash2 } from 'lucide-react';
import { getGetMyAccountDeletionRequestsQueryKey, useGetMyAccountDeletionRequests } from '@workspace/api-client-react';
import { DeletionStatusBadge } from './DeletionStatusBadge';
import { deletionStatusDetail, formatDeletionDate } from '@/lib/accountDeletion';

export function AccountDeletionHistory() {
  const { user, isSignedIn } = useUser();
  const userId = user?.id;
  const { data, isLoading, isError, refetch } = useGetMyAccountDeletionRequests({ query: {
    queryKey: [...getGetMyAccountDeletionRequestsQueryKey(), userId ?? 'anonymous'],
    enabled: Boolean(isSignedIn && userId), staleTime: 30_000, refetchInterval: 120_000, retry: 1,
  } });
  return <section className="deletion-account-section surface" aria-labelledby="deletion-account-title" data-testid="section-account-deletion">
    <div className="form-section-title"><Trash2 size={20} aria-hidden="true" /><div><h2 id="deletion-account-title" className="story">Delete account and data</h2><p>Requests are reviewed and fulfilled manually by the owner. Nothing is deleted when you submit.</p></div></div>
    <Link href="/delete-account" className="button-quiet deletion-entry" data-testid="link-account-delete-request">Request account deletion <ArrowRight size={15} /></Link>
    <h3 className="deletion-subhead">Your requests</h3>
    {isLoading ? <div className="skeleton skeleton-wide" aria-label="Loading requests" />
      : isError ? <div className="deletion-inline-error"><p className="form-error">Your request history could not be loaded.</p><button type="button" className="small-action" onClick={() => void refetch()} data-testid="button-retry-deletion-history">Try again</button></div>
      : !data?.length ? <p className="deletion-help" data-testid="text-no-deletion-requests">You have not requested account deletion.</p>
      : <ul className="deletion-history">{data.map(r => <li key={r.id} data-testid={`row-deletion-request-${r.id}`}>
          <div className="deletion-row-top"><DeletionStatusBadge status={r.status} testId={`status-deletion-${r.id}`} /><span>Submitted {formatDeletionDate(r.createdAt)}</span></div>
          <p>{deletionStatusDetail[r.status]}</p>
          <small>Contact email: {r.email} · Updated {formatDeletionDate(r.updatedAt)}</small>
          {r.reviewNote && <blockquote>{r.reviewNote}</blockquote>}
        </li>)}</ul>}
  </section>;
}
