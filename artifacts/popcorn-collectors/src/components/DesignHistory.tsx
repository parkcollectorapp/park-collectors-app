import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useUser } from '@clerk/react';
import { History, LoaderCircle, RotateCcw } from 'lucide-react';
import {
  getGetDesignHistoryQueryKey, useGetDesignHistory, useRestoreDesignCombination,
  type DesignHistoryEntry,
} from '@workspace/api-client-react';
import '../design-history.css';

function Entry({ entry, ownerId }: { entry: DesignHistoryEntry; ownerId?: string }) {
  const qc = useQueryClient();
  const restore = useRestoreDesignCombination();
  const [confirmRestore, setConfirmRestore] = useState(false);
  const [restoreError, setRestoreError] = useState('');
  const [restoredGroups, setRestoredGroups] = useState<number | null>(null);
  const confirmedBy = entry.confirmedBy === 'owner-approved-exact-name-rule'
    ? 'Owner-approved exact-name rule'
    : `${entry.confirmedBy} (owner account ID)`;
  const label = (id: string) => {
    const release = entry.releases.find(r => r.id === id);
    return release ? `${release.name} · ${release.park || release.destination} · ${release.releaseDate || release.year} (ID: ${id})` : `Release ID: ${id}`;
  };
  const isSeparation = entry.releases.length > 0 && entry.releases.every(r => !!r.resultingCanonicalId);
  const previousIds = [...new Set(entry.releases.map(r => r.previousCanonicalId))];
  const resultingIds = [...new Set(entry.releases.map(r => r.resultingCanonicalId).filter((x): x is string => !!x))];
  const kind = isSeparation ? 'Separation' : 'Combination';
  const canRestore = !isSeparation && !!ownerId && entry.confirmedBy === ownerId;
  const runRestore = () => {
    setRestoreError('');
    restore.mutate({ id: entry.id }, {
      onSuccess: designs => {
        setConfirmRestore(false);
        setRestoredGroups(designs.length);
        void qc.invalidateQueries();
      },
      onError: error => {
        const status = (error as { status?: number } | null)?.status;
        setRestoreError(status === 409
          ? 'This combination has changed since then, so it was not restored. Review the current catalog history.'
          : status === 403 || status === 401
            ? 'Owner access is required to restore this combination.'
            : 'The restore could not be confirmed. Refresh the history before trying again.');
      },
    });
  };
  return <details className="dh-entry surface" data-testid={`history-entry-${entry.id}`}>
    <summary><strong className="story">{isSeparation ? `${label(entry.canonicalId)} → ${resultingIds.length} groups (${entry.releases.length} releases)` : `${entry.releases.length} releases → ${label(entry.canonicalId)}`}</strong><span>{kind} #{entry.id} · <time dateTime={entry.confirmedAt}>{new Date(entry.confirmedAt).toLocaleString()}</time></span></summary>
     <div className="dh-details">
      <p><strong>Confirmed by:</strong> <span className="dh-id">{confirmedBy}</span></p>
      <h3 className="story">Before this {kind.toLowerCase()}</h3>
      {previousIds.map(id => <div className="dh-group" key={id}>
        <p><strong>Grouping / display release:</strong> {label(id)}</p>
        <ul>{entry.releases.filter(r => r.previousCanonicalId === id).map(r => <li key={r.id}>{label(r.id)}</li>)}</ul>
      </div>)}
      <h3 className="story">After this {kind.toLowerCase()}</h3>
      {isSeparation ? <>
        {resultingIds.map(id => <div className="dh-group" key={id}>
          <p><strong>Grouping / display release:</strong> {label(id)}</p>
          <ul>{entry.releases.filter(r => r.resultingCanonicalId === id).map(r => <li key={r.id}>{label(r.id)}</li>)}</ul>
        </div>)}
        <p>Original release records and listings are preserved. Selections made while combined carry to every resulting group; earlier untouched choices stay with their original releases.</p>
      </> : <>
        <p><strong>Grouping / display release:</strong> {label(entry.canonicalId)}</p>
        <p>All {entry.releases.length} releases listed above are in this group. Original release records, listings and collector selections are preserved.</p>
      </>}
      {canRestore && <div className="dh-restore">
        {restoredGroups !== null
          ? <p className="dh-restore-result" role="status">Restored {restoredGroups} prior design groups from {entry.releases.length} releases.</p>
          : confirmRestore
            ? <div className="dh-restore-confirm">
              <p>Restore the {previousIds.length} saved design groups from before this combination? The {entry.releases.length} release records and collectors’ individual collection choices will remain unchanged.</p>
              <div className="dh-actions">
                <button type="button" className="button-quiet" onClick={() => setConfirmRestore(false)} disabled={restore.isPending}>Cancel</button>
                <button type="button" className="button-gold" onClick={runRestore} disabled={restore.isPending} data-testid={`button-confirm-restore-combination-${entry.id}`}>
                  {restore.isPending ? <><LoaderCircle size={15} className="cd-spin" /> Restoring…</> : <><RotateCcw size={15} /> Restore {previousIds.length} groups</>}
                </button>
              </div>
            </div>
            : <button type="button" className="button-quiet" onClick={() => setConfirmRestore(true)} data-testid={`button-restore-combination-${entry.id}`}>
              <RotateCcw size={15} /> Restore previous grouping
            </button>}
        {restoreError && <p className="dh-restore-error" role="alert">{restoreError}</p>}
      </div>}
    </div>
  </details>;
}

export function DesignHistory() {
  const { user } = useUser();
  const [cursors, setCursors] = useState<number[]>([]);
  const beforeId = cursors.at(-1);
  const { data, isLoading, isError, isFetching, refetch } = useGetDesignHistory(
    beforeId ? { beforeId } : undefined,
    { query: { queryKey: getGetDesignHistoryQueryKey(beforeId ? { beforeId } : undefined), staleTime: 0, refetchOnMount: 'always', refetchInterval: 60_000 } },
  );
  return <section className="design-history" aria-labelledby="design-history-title" data-testid="section-design-history">
    <div className="cd-head surface"><div className="import-icon"><History /></div><div>
      <div className="eyebrow">PRIVATE OWNER RECORD</div>
      <h2 className="story" id="design-history-title">Design combination &amp; separation history</h2>
      <p>Newest confirmations first. Exact-name repeats follow the owner's approved grouping rule. Other combinations require explicit owner review.</p>
      <p className="cd-hint">History starts with confirmations made after this feature was added. Earlier decisions cannot be reconstructed from the latest membership. Release details below are saved as they were at confirmation.</p>
    </div></div>
    <div className="dh-actions"><button className="button-quiet" disabled={isFetching} onClick={() => { if (beforeId) setCursors([]); else void refetch(); }} data-testid="button-history-refresh">Refresh latest</button></div>
    {isLoading ? <p role="status">Loading confirmation history…</p>
      : isError ? <div className="empty-panel" role="alert"><p>History could not load. Owner access is required.</p><button className="button-quiet" onClick={() => void refetch()} data-testid="button-history-retry">Try again</button></div>
      : <>{data?.entries.length ? data.entries.map(entry => <Entry key={entry.id} entry={entry} ownerId={user?.id} />) : <div className="empty-panel"><h3 className="story">No recorded confirmations{beforeId ? ' on this page' : ' yet'}</h3><p>New owner confirmations will appear here automatically.</p></div>}
        <nav className="dh-actions" aria-label="History pages">
          {cursors.length > 0 && <button className="button-quiet" onClick={() => setCursors(c => c.slice(0, -1))} data-testid="button-history-newer">Newer records</button>}
          {data?.hasMore && <button className="button-quiet" onClick={() => setCursors(c => [...c, data.entries[data.entries.length - 1].id])} data-testid="button-history-older">Older records</button>}
        </nav>
      </>}
  </section>;
}
