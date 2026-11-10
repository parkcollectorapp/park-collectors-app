import type { AccountDeletionRequestStatus } from '@workspace/api-client-react';

export const deletionStatusLabels: Record<AccountDeletionRequestStatus, string> = {
  received: 'Request received',
  in_review: 'Verifying identity',
  completed: 'Manually completed',
  unable_to_verify: 'Unable to verify',
};

export const deletionStatusDetail: Record<AccountDeletionRequestStatus, string> = {
  received: 'Nothing has been deleted yet. The owner will contact the supplied email to verify ownership.',
  in_review: 'Nothing has been deleted yet. Identity verification or manual fulfillment is underway.',
  completed: 'The owner recorded that the manual deletion steps were carried out. See the response for anything retained.',
  unable_to_verify: 'No data was deleted because account ownership could not be verified.',
};

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function formatDeletionDate(value: string) {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

