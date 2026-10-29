import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import {
  getGetAdminStatsQueryKey, getGetListingsQueryKey, getGetMyShelfQueryKey, useDeleteListing,
} from '@workspace/api-client-react';
import type { Listing, ListingWithdrawalInput } from '@workspace/api-client-react';
import { apiFailure } from '@/components/CollectorProfileGate';
import './listing-withdrawal.css';

export type WithdrawalAction = ListingWithdrawalInput['action'];
export type WithdrawalReason = ListingWithdrawalInput['reason'];

export const withdrawalReasonLabels: Record<WithdrawalReason, string> = {
  decided_not_to_sell: 'Decided not to sell',
  sold_elsewhere: 'Sold somewhere else',
  lost_or_stolen: 'Lost or stolen',
  damaged: 'Damaged',
  other: 'Other',
};
export const withdrawalActionLabels: Record<WithdrawalAction, string> = { canceled: 'Canceled', deleted: 'Deleted' };
const reasons = Object.keys(withdrawalReasonLabels) as WithdrawalReason[];
export const NOTE_MAX = 1000;

/** Only unsold listings in the listed status can be withdrawn by their seller. */
export function canWithdraw(listing: Pick<Listing, 'status'>) {
  return (listing.status ?? 'listed') === 'listed';
}

export function validateWithdrawal(reason: WithdrawalReason | '', note: string): string {
  if (!reason) return 'Choose a reason before continuing.';
  if (note.length > NOTE_MAX) return `Keep the explanation under ${NOTE_MAX} characters.`;
  if (reason === 'other' && !note.trim()) return 'Please explain your reason when choosing Other.';
  return '';
}

export function ListingWithdrawalDialog({ listing, initialAction = 'canceled', onClose }: {
  listing: Listing; initialAction?: WithdrawalAction; onClose: () => void;
}) {
  const qc = useQueryClient();
  const remove = useDeleteListing();
  const [action, setAction] = useState<WithdrawalAction>(initialAction);
  const [reason, setReason] = useState<WithdrawalReason | ''>('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const busy = remove.isPending;
  const close = () => { if (!busy) onClose(); };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const problem = validateWithdrawal(reason, note);
    if (problem) { setError(problem); return; }
    setError('');
    const trimmed = note.trim();
    const data: ListingWithdrawalInput = { action, reason: reason as WithdrawalReason, ...(trimmed ? { note: trimmed } : {}) };
    remove.mutate({ id: listing.id, data }, {
      onSuccess: () => {
        void qc.invalidateQueries({ queryKey: getGetListingsQueryKey() });
        void qc.invalidateQueries({ queryKey: getGetMyShelfQueryKey() });
        void qc.invalidateQueries({ queryKey: getGetAdminStatsQueryKey() });
        void qc.invalidateQueries({ queryKey: ['/api/collectors/admin/listing-withdrawals'] });
        onClose();
      },
      onError: err => setError(apiFailure(err).data?.error || 'This listing could not be removed. Please try again.'),
    });
  };

  if (!canWithdraw(listing)) {
    return <div className="modal-backdrop" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <section className="modal surface lw-modal" role="dialog" aria-modal="true" aria-labelledby="lw-title">
        <div className="modal-head"><div><span className="eyebrow">LISTING IN PROGRESS</span><h2 className="story" id="lw-title">This listing cannot be withdrawn</h2></div><button className="icon-only" onClick={onClose} aria-label="Close"><X /></button></div>
        <p className="lw-note" data-testid="text-withdraw-blocked">A buyer has already reserved or paid for this piece. Handle it from your orders instead.</p>
      </section>
    </div>;
  }

  return <div className="modal-backdrop" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) close(); }}>
    <section className="modal surface lw-modal" role="dialog" aria-modal="true" aria-labelledby="lw-title" data-testid="dialog-withdraw-listing">
      <div className="modal-head">
        <div><span className="eyebrow">TAKE DOWN A LISTING</span><h2 className="story" id="lw-title">Remove {listing.bucketName}</h2></div>
        <button className="icon-only" type="button" disabled={busy} onClick={close} aria-label="Close withdrawal form" data-testid="button-close-withdraw"><X /></button>
      </div>
      <form className="form-stack" onSubmit={submit} noValidate>
        <fieldset className="lw-actions"><legend>What would you like to do?</legend>
          {(['canceled', 'deleted'] as WithdrawalAction[]).map(a => <label key={a} className={`lw-action ${action === a ? 'is-on' : ''}`}>
            <input type="radio" name="lw-action" value={a} checked={action === a} onChange={() => setAction(a)} data-testid={`radio-action-${a}`} />
            <span><strong>{a === 'canceled' ? 'Cancel listing' : 'Delete listing'}</strong><small>{a === 'canceled' ? 'Stop offering this piece for now.' : 'Remove this post entirely.'}</small></span>
          </label>)}
        </fieldset>
        <fieldset className="lw-reasons"><legend>Reason (required)</legend>
          {reasons.map(r => <label key={r} className={`lw-reason ${reason === r ? 'is-on' : ''}`}>
            <input type="radio" name="lw-reason" value={r} checked={reason === r} onChange={() => { setReason(r); setError(''); }} data-testid={`radio-reason-${r}`} />
            <span>{withdrawalReasonLabels[r]}</span>
          </label>)}
        </fieldset>
        <label>{reason === 'other' ? 'Explain your reason (required)' : 'Details (optional)'}
          <textarea className="input-night" maxLength={NOTE_MAX} rows={3} value={note} onChange={e => setNote(e.target.value)} data-testid="input-withdraw-note" />
          <small className="lw-count">{note.length}/{NOTE_MAX}</small>
        </label>
        <p className="lw-note">Either way the listing leaves the marketplace. This is not an order cancellation: no fee is charged and no refund is issued. Your reason is shared only with the owner.</p>
        {error && <p className="form-error" role="alert" data-testid="text-withdraw-error">{error}</p>}
        <div className="lw-buttons">
          <button type="button" className="button-quiet" disabled={busy} onClick={close} data-testid="button-keep-listing">Keep listing</button>
          <button type="submit" className="button-gold danger-action" disabled={busy} data-testid="button-confirm-withdraw">{busy ? 'Removing...' : action === 'canceled' ? 'Cancel listing' : 'Delete listing'}</button>
        </div>
      </form>
    </section>
  </div>;
}
