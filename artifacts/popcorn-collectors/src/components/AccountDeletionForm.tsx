import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { LoaderCircle, MailCheck } from 'lucide-react';
import { getGetMyAccountDeletionRequestsQueryKey, useRequestAccountDeletion } from '@workspace/api-client-react';
import { EMAIL_PATTERN } from '@/lib/accountDeletion';
import { apiFailure } from './CollectorProfileGate';

const NOTE_MAX = 1000;

export function AccountDeletionForm({ defaultEmail = '', compact = false }: { defaultEmail?: string; compact?: boolean }) {
  const qc = useQueryClient();
  const request = useRequestAccountDeletion();
  const [email, setEmail] = useState(defaultEmail);
  const [note, setNote] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [receipt, setReceipt] = useState('');
  const trimmed = email.trim();
  const valid = EMAIL_PATTERN.test(trimmed) && trimmed.length <= 254 && note.length <= NOTE_MAX && confirmed;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!valid || request.isPending) return;
    request.mutate({ data: { email: trimmed, confirmed: true, ...(note.trim() ? { note: note.trim() } : {}) } }, {
      onSuccess: res => {
        setReceipt(res.message);
        setNote(''); setConfirmed(false);
        void qc.invalidateQueries({ queryKey: getGetMyAccountDeletionRequestsQueryKey() });
      },
    });
  };

  if (receipt) return <div className="deletion-receipt surface" role="status" data-testid="status-deletion-receipt">
    <MailCheck size={24} aria-hidden="true" />
    <h2 className="story">Request received, account not deleted yet</h2>
    <p>{receipt}</p>
    <p>Your account and data have not been deleted. The owner will contact the email you provided to verify ownership before any manual deletion begins. Target completion is within 30 days after verification.</p>
    <button type="button" className="button-quiet" onClick={() => { setReceipt(''); request.reset(); }} data-testid="button-deletion-another">Submit another request</button>
  </div>;

  return <form className={`deletion-form surface ${compact ? 'deletion-form-compact' : ''}`} onSubmit={submit} noValidate>
    <label htmlFor="deletion-email">Contact email
      <input id="deletion-email" className="input-night" type="email" autoComplete="email" maxLength={254} required value={email} onChange={e => setEmail(e.target.value)} aria-describedby="deletion-email-help" data-testid="input-deletion-email" />
    </label>
    <p id="deletion-email-help" className="deletion-help">Used only to contact you for identity verification. Entering an email does not prove you own an account.</p>
    <label htmlFor="deletion-note">Anything the owner should know (optional)
      <textarea id="deletion-note" className="input-night" rows={4} maxLength={NOTE_MAX} value={note} onChange={e => setNote(e.target.value)} aria-describedby="deletion-note-help" data-testid="input-deletion-note" />
    </label>
    <p id="deletion-note-help" className="deletion-help">Do not include passwords, payment information, or photos of ID. {note.length}/{NOTE_MAX}</p>
    <label className="confirm-check" htmlFor="deletion-confirm">
      <input id="deletion-confirm" type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} data-testid="checkbox-deletion-confirm" />
      <span>I am requesting deletion of my Park Collectors account and its associated data. I understand nothing is deleted immediately and some records may be retained as required.</span>
    </label>
    {request.isError && <p className="form-error" role="alert" data-testid="text-deletion-error">{apiFailure(request.error).data?.error || 'We could not send your request. Please try again.'}</p>}
    <button type="submit" className="button-gold form-submit" disabled={!valid || request.isPending} data-testid="button-submit-deletion">
      {request.isPending ? <><LoaderCircle size={16} className="deletion-spin" aria-hidden="true" /> Sending request…</> : 'Send deletion request'}
    </button>
  </form>;
}
