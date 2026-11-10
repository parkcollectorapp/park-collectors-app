import type { AccountDeletionRequestStatus } from '@workspace/api-client-react';
import { deletionStatusLabels } from '@/lib/accountDeletion';

export function DeletionStatusBadge({ status, testId }: { status: AccountDeletionRequestStatus; testId?: string }) {
  return <span className={`deletion-status deletion-status-${status}`} data-testid={testId}>{deletionStatusLabels[status]}</span>;
}
