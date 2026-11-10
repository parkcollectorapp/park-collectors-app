import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ClipboardCheck, LoaderCircle } from 'lucide-react';
import {
  getGetAccountDeletionQueueQueryKey, getGetMyAccountDeletionRequestsQueryKey,
  useGetAccountDeletionQueue, useReviewAccountDeletionRequest,
  type AccountDeletionRequest, type AccountDeletionReviewStatus,
} from '@workspace/api-client-react';
import { DeletionStatusBadge } from './DeletionStatusBadge';
import { deletionStatusLabels, formatDeletionDate } from '@/lib/accountDeletion';
import { apiFailure } from './CollectorProfileGate';
import './account-deletion.css';

const MIN_COMPLETION_NOTE = 20;
const statuses: AccountDeletionReviewStatus[] = ['received', 'in_review', 'unable_to_verify', 'completed'];

function ReviewCard({ request, ownerId }: { request: AccountDeletionRequest; ownerId?: string }) {
  const qc = useQueryClient();
  const review = useReviewAccountDeletionRequest();
  const [status, setStatus] = useState<AccountDeletionReviewStatus>(request.status);
  const [verified, setVerified] = useState(request.identityVerified);
  const [note, setNote] = useState(request.reviewNote);
  const [fulfilled, setFulfilled] = useState(false);
  const [error, setError] = useState('');
  const terminal = request.status === 'completed';
  const completing = status === 'completed';
  const trimmed = note.trim();
  const valid = trimmed.length > 0 && trimmed.length <= 2000 && (!completing || (verified && fulfilled && trimmed.length >= MIN_COMPLETION_NOTE));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!valid || review.isPending) return;
    setError('');
    review.mutate({ id: request.id, data: { status, identityVerified: verified, reviewNote: trimmed, expectedUpdatedAt: request.updatedAt, fulfillmentConfirmed: completing ? fulfilled : false } }, {
      onSuccess: () => {
        setFulfilled(false);
        void qc.invalidateQueries({ queryKey: getGetAccountDeletionQueueQueryKey() });
        void qc.invalidateQueries({ queryKey: getGetMyAccountDeletionRequestsQueryKey() });
      },
      onError: err => {
        const f = apiFailure(err);
        if (f.status === 409) { setError('This request changed since you opened it. The latest version has been loaded; review it and save again.'); void qc.invalidateQueries({ queryKey: getGetAccountDeletionQueueQueryKey() }); }
        else setError(f.data?.error || 'The review could not be saved. Try again.');
      },
    });
  };

  return <article className="deletion-queue-card surface" data-testid={`card-deletion-request-${request.id}`}>
    <header className="deletion-row-top">
      <DeletionStatusBadge status={request.status} testId={`status-queue-${request.id}`} />
      <span className={`deletion-source deletion-source-${request.source}`}>{request.source === 'account' ? 'Signed-in request' : request.identityVerified ? 'Public request' : 'Public, identity unverified'}</span>
    </header>
    <dl className="deletion-facts">
      <div><dt>Contact email</dt><dd data-testid={`text-queue-email-${request.id}`}>{request.email}</dd></div>
      <div><dt>Member ID</dt><dd>{request.memberId ?? 'Not linked'}</dd></div>
      <div><dt>Submitted</dt><dd>{formatDeletionDate(request.createdAt)}</dd></div>
      <div><dt>Identity verified</dt><dd>{request.identityVerified ? 'Yes' : 'No'}</dd></div>
    </dl>
    {request.note && <blockquote className="deletion-requester-note">{request.note}</blockquote>}
    {terminal ? <div className="deletion-terminal"><ClipboardCheck size={16} aria-hidden="true" /><div><strong>Fulfillment recorded {formatDeletionDate(request.updatedAt)}</strong><p>{request.reviewNote}</p></div></div>
    : <form className="form-stack deletion-review-form" onSubmit={submit}>
      <label htmlFor={`status-${request.id}`}>Status
        <select id={`status-${request.id}`} className="input-night" value={status} onChange={e => setStatus(e.target.value as AccountDeletionReviewStatus)} data-testid={`select-deletion-status-${request.id}`}>
          {statuses.map(s => <option key={s} value={s}>{s === 'completed' ? 'Record manual completion' : deletionStatusLabels[s]}</option>)}
        </select>
      </label>
      <label className="confirm-check" htmlFor={`verified-${request.id}`}>
        <input id={`verified-${request.id}`} type="checkbox" checked={verified} onChange={e => setVerified(e.target.checked)} data-testid={`checkbox-identity-verified-${request.id}`} />
        <span>Account ownership was verified through the signed-in identity or a separate ownership check.</span>
      </label>
      {completing && <div className="deletion-warning" role="note"><AlertTriangle size={17} aria-hidden="true" /><p>Before recording completion, verify every store was handled manually: all app data, the Clerk identity, and connected providers (payment, email, push). This form only records what you did; it deletes nothing.</p></div>}
      <label htmlFor={`note-${request.id}`}>{completing ? 'Steps completed and data retained' : 'Review note'}
        <textarea id={`note-${request.id}`} className="input-night" rows={3} maxLength={2000} value={note} onChange={e => setNote(e.target.value)} data-testid={`input-review-note-${request.id}`} />
      </label>
      <p className="deletion-help">This response is visible to the requester when the request was made while signed in. Do not include passwords, verification codes, or another member’s private information.</p>
      {completing && <p className="deletion-help">At least {MIN_COMPLETION_NOTE} characters. {trimmed.length} so far.</p>}
      {completing && <label className="confirm-check" htmlFor={`fulfilled-${request.id}`}>
        <input id={`fulfilled-${request.id}`} type="checkbox" checked={fulfilled} onChange={e => setFulfilled(e.target.checked)} data-testid={`checkbox-fulfillment-${request.id}`} />
        <span>I confirm I manually completed the deletion steps described above and noted any retained records.</span>
      </label>}
      {completing && !verified && <p className="form-error">Identity must be verified before completion can be recorded.</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="button-gold" type="submit" disabled={!valid || review.isPending || !ownerId} data-testid={`button-save-review-${request.id}`}>
        {review.isPending ? <><LoaderCircle size={15} className="deletion-spin" aria-hidden="true" /> Saving…</> : completing ? 'Record manual completion' : 'Save review'}
      </button>
    </form>}
  </article>;
}

export function AccountDeletionQueue({ ownerId }: { ownerId?: string }) {
  const { data, isLoading, isError, refetch } = useGetAccountDeletionQueue({ query: {
    queryKey: [...getGetAccountDeletionQueueQueryKey(), ownerId ?? 'none'],
    enabled: Boolean(ownerId), staleTime: 30_000, refetchInterval: 60_000, retry: 1,
  } });
  const open = data?.filter(r => r.status !== 'completed') ?? [];
  const done = data?.filter(r => r.status === 'completed') ?? [];
  return <section className="deletion-queue" aria-labelledby="deletion-queue-title" data-testid="section-deletion-queue">
    <div className="title-block"><div><div className="eyebrow">PRIVACY REQUESTS</div><h2 id="deletion-queue-title" className="story deletion-queue-title">Account deletion queue</h2>
      <p className="intro-copy">This queue records manual fulfillment. Saving here never deletes any member data. Verify ownership with the requester, carry out deletion yourself, then record exactly what was removed and retained.</p></div></div>
    {isLoading ? <div className="skeleton skeleton-wide" aria-label="Loading deletion queue" />
      : isError ? <div className="deletion-inline-error"><p className="form-error">The deletion queue could not be loaded.</p><button type="button" className="small-action" onClick={() => void refetch()} data-testid="button-retry-deletion-queue">Try again</button></div>
      : !data?.length ? <div className="empty-panel"><h3 className="story">No deletion requests</h3><p>New requests from the public page and member accounts appear here.</p></div>
      : <>
        <div className="deletion-queue-list">{open.map(r => <ReviewCard key={`${r.id}-${r.updatedAt}`} request={r} ownerId={ownerId} />)}</div>
        {!open.length && <p className="deletion-help">No open requests.</p>}
        {done.length > 0 && <details className="deletion-done"><summary>Completed records ({done.length})</summary><div className="deletion-queue-list">{done.map(r => <ReviewCard key={r.id} request={r} ownerId={ownerId} />)}</div></details>}
      </>}
  </section>;
}
