import { useRef, useState } from 'react';
import { AlertTriangle, ExternalLink, RefreshCw, Search } from 'lucide-react';
import { Link } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import {
  getGetReleaseResearchInboxQueryKey,
  useGetReleaseResearchInbox,
  useReviewReleaseResearchFinding,
  useRunOwnerReleaseResearch,
} from '@workspace/api-client-react';
import type { ReleaseResearchFinding, ReleaseResearchRun } from '@workspace/api-client-react';
import './owner-release-research.css';

export const RESEARCH_PAGE_SIZE = 30;
type Status = 'pending' | 'approved' | 'rejected' | 'published';
const FILTERS: { value: Status; label: string }[] = [
  { value: 'pending', label: 'Pending' },
  { value: 'published', label: 'Published automatically' },
  { value: 'approved', label: 'Kept for catalog update' },
  { value: 'rejected', label: 'Dismissed' },
];
const REVIEW_LABEL: Record<Exclude<Status, 'published'>, string> = {
  approved: 'Keep for catalog update',
  rejected: 'Dismiss',
  pending: 'Return to pending',
};
const STATUS_LABEL: Record<Status, string> = { pending: 'Pending review', published: 'Published automatically', approved: 'Kept for catalog update', rejected: 'Dismissed' };
const RUN_LABEL: Record<ReleaseResearchRun['status'], string> = {
  running: 'Running', completed: 'Completed', partial: 'Partially completed', failed: 'Failed',
};

function fmt(d: string | null | undefined) {
  if (!d) return '';
  const t = new Date(d);
  return isNaN(t.getTime()) ? d : t.toLocaleString();
}

function safeHref(url: string) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
  } catch { return null; }
}

function errMsg(e: unknown) {
  if (e && typeof e === 'object') {
    const d = (e as { data?: { error?: unknown } }).data;
    if (d && typeof d.error === 'string') return d.error;
    if (e instanceof Error && e.message) return e.message;
  }
  return 'Something went wrong.';
}

function RunCard({ run }: { run: ReleaseResearchRun }) {
  return <li className={`orr-run orr-run-${run.status}`} data-testid={`run-${run.day}`}>
    <div className="orr-run-top">
      <strong>{run.day}</strong>
      <span className={`orr-pill orr-pill-${run.status}`} data-testid={`status-run-${run.day}`}>{RUN_LABEL[run.status]}</span>
    </div>
    <p>{run.queriesCompleted} of {run.queriesTotal} searches finished, {run.findingsAdded} new source{run.findingsAdded === 1 ? '' : 's'} added, {run.productsPublished} product{run.productsPublished === 1 ? '' : 's'} published.</p>
    <p className="orr-muted">Started {fmt(run.startedAt)}{run.finishedAt ? `, finished ${fmt(run.finishedAt)}` : ''}</p>
    {run.errors.length > 0 && <ul className="orr-run-errors" data-testid={`errors-run-${run.day}`}>
      {run.errors.map((e, i) => <li key={i}>{e}</li>)}
    </ul>}
  </li>;
}

function FindingCard({ f, busy, onReview, error }: { f: ReleaseResearchFinding; busy: boolean; onReview: (s: Exclude<Status, 'published'>) => void; error?: string }) {
  const href = safeHref(f.url);
  return <li className="orr-finding" data-testid={`card-finding-${f.id}`}>
    <div className="orr-finding-top">
      <span className={`orr-pill orr-pill-${f.status}`} data-testid={`status-finding-${f.id}`}>{STATUS_LABEL[f.status]}</span>
    <span className="orr-kind">{f.status === 'published' ? 'Passed automatic source checks' : 'Source article, not verified'}</span>
    </div>
    <h4 data-testid={`text-finding-title-${f.id}`}>{f.title}</h4>
    {href
      ? <a className="orr-link" href={href} target="_blank" rel="noopener noreferrer" data-testid={`link-finding-${f.id}`}>{new URL(href).hostname}<ExternalLink size={12} aria-hidden="true" /></a>
      : <span className="orr-muted">Link unavailable</span>}
    {f.summary && <p className="orr-summary">{f.summary}</p>}
    <div className="orr-tags">
      {f.categories.map(c => <span key={`c-${c}`} className="orr-tag">{c}</span>)}
      {f.scopes.map(s => <span key={`s-${s}`} className="orr-tag orr-tag-scope">{s}</span>)}
    </div>
    <p className="orr-muted">Found {fmt(f.discoveredAt)}, last seen {fmt(f.lastSeenAt)}{f.reviewedAt ? `, reviewed ${fmt(f.reviewedAt)}` : ''}</p>
    {f.publishedItemId && f.publishedCategory && <p className="orr-published-link">
      <Link className="text-link" href={f.publishedCategory === 'buckets'
        ? `/bucket/${encodeURIComponent(f.publishedItemId)}`
        : `/catalog/${f.publishedCategory}/${encodeURIComponent(f.publishedItemId)}`}>Open catalog entry</Link>
    </p>}
    {f.status !== 'published' && <div className="orr-actions">
      {(['approved', 'rejected', 'pending'] as Exclude<Status, 'published'>[]).filter(s => s !== f.status).map(s =>
        <button key={s} type="button" className={s === 'approved' ? 'button-gold orr-btn' : 'button-quiet orr-btn'} disabled={busy}
          onClick={() => onReview(s)} data-testid={`button-review-${s}-${f.id}`}>{busy ? 'Saving...' : REVIEW_LABEL[s]}</button>)}
    </div>}
    {error && <p className="orr-inline-error" role="alert" data-testid={`error-review-${f.id}`}>{error} Try the button again.</p>}
  </li>;
}

export function OwnerReleaseResearch({ ownerId }: { ownerId?: string }) {
  const qc = useQueryClient();
  const [status, setStatus] = useState<Status>('pending');
  const [page, setPage] = useState(0);
  const params = { status, offset: page * RESEARCH_PAGE_SIZE };
  const { data, isLoading, isError, refetch, isFetching } = useGetReleaseResearchInbox(params, {
    query: { queryKey: [...getGetReleaseResearchInboxQueryKey(params), ownerId], enabled: !!ownerId, refetchInterval: 60000 },
  });
  const run = useRunOwnerReleaseResearch();
  const review = useReviewReleaseResearchFinding();
  const runLock = useRef(false);
  const [runResult, setRunResult] = useState<ReleaseResearchRun | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reviewErrors, setReviewErrors] = useState<Record<string, string>>({});

  const invalidate = () => qc.invalidateQueries({ queryKey: getGetReleaseResearchInboxQueryKey() });
  const anyRunning = data?.runs.some(r => r.status === 'running' && Date.now()-new Date(r.startedAt).getTime()<15*60*1000) ?? false;
  const running = run.isPending || anyRunning;

  async function startRun() {
    if (!ownerId || runLock.current || running) return;
    runLock.current = true;
    setRunError(null);
    try {
      const r = await run.mutateAsync();
      setRunResult(r);
      await invalidate();
    } catch (e) {
      setRunError(errMsg(e));
      await invalidate();
    } finally { runLock.current = false; }
  }

  async function doReview(id: string, s: Exclude<Status, 'published'>) {
    if (busyId) return;
    setBusyId(id);
    setReviewErrors(p => { const n = { ...p }; delete n[id]; return n; });
    try {
      await review.mutateAsync({ id, data: { status: s } });
      await invalidate();
    } catch (e) {
      setReviewErrors(p => ({ ...p, [id]: errMsg(e) }));
    } finally { setBusyId(null); }
  }

  const total = data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / RESEARCH_PAGE_SIZE));

  return <section className="orr surface" aria-labelledby="orr-title" data-testid="section-owner-release-research">
    <header className="orr-head">
      <div>
        <div className="eyebrow">OWNER'S RESEARCH DESK</div>
        <h2 id="orr-title" className="story">Release source research</h2>
        <p className="orr-sub">Private to the owner. Searches cover all seven collectible categories across U.S. and international parks.</p>
      </div>
      <div className="orr-controls">
        <button type="button" className="button-quiet orr-refresh" onClick={() => void refetch()} disabled={!ownerId || isFetching} data-testid="button-refresh-research">
          <RefreshCw size={14} className={isFetching ? 'orr-spin' : ''} aria-hidden="true" /> Refresh
        </button>
        <button type="button" className="button-gold orr-run-btn" onClick={() => void startRun()} disabled={!ownerId || running} aria-busy={running} data-testid="button-run-research">
          <Search size={14} aria-hidden="true" /> {running ? 'Search in progress...' : "Run today's search"}
        </button>
      </div>
    </header>

    <div className="orr-notice" data-testid="notice-not-catalog">
      <AlertTriangle size={16} aria-hidden="true" />
      <div>
        <strong>These are sourced articles, not verified product records.</strong>
        <p>Only exact, well-sourced releases that pass the automatic checks publish to the catalog. Unclear sources stay here for your review. Manual and scheduled searches publish qualifying releases to New Releases and notify completed members; release emails go only to members who enabled them.</p>
      </div>
    </div>
    <p className="orr-schedule" data-testid="text-schedule-status">Daily target: 6:00 AM America/New_York. Schedule activation is not confirmed here; verify the next run in the separate scheduled project’s publishing history. A successful manual run alone does not confirm the schedule.</p>

    {runError && <div className="orr-alert" role="alert" data-testid="error-run-research"><AlertTriangle size={16} /><div><strong>Today's search could not be started.</strong><p>{runError}</p><button type="button" className="button-quiet" onClick={() => void startRun()} disabled={running} data-testid="button-retry-run">Try again</button></div></div>}
    {runResult && !runError && <div className={`orr-result orr-result-${runResult.status}`} role="status" data-testid="text-run-result">
      <strong>Manual search {RUN_LABEL[runResult.status].toLowerCase()}.</strong> {runResult.queriesCompleted} of {runResult.queriesTotal} searches finished, {runResult.findingsAdded} new source{runResult.findingsAdded === 1 ? '' : 's'} added and {runResult.productsPublished} product{runResult.productsPublished === 1 ? '' : 's'} published.
      {runResult.errors.length > 0 && <ul className="orr-run-errors">{runResult.errors.map((e, i) => <li key={i}>{e}</li>)}</ul>}
    </div>}

    {!ownerId || isLoading ? <div className="orr-skeleton" aria-label="Loading research"><div className="skeleton" /><div className="skeleton" /><div className="skeleton" /></div>
    : isError || !data ? <div className="orr-alert" role="alert" data-testid="error-research"><AlertTriangle size={16} /><div><strong>The research inbox could not be loaded.</strong><p>No sources are shown rather than an incomplete list.</p><button className="button-quiet" type="button" onClick={() => void refetch()} data-testid="button-retry-research">Try again</button></div></div>
    : <>
      {data.runs.length > 0 && <div className="orr-block">
        <h3 className="story">Recent runs</h3>
        <ul className="orr-runs">{data.runs.map(r => <RunCard key={`${r.day}-${r.startedAt}`} run={r} />)}</ul>
      </div>}

      <div className="orr-block">
        <div className="orr-filter-row">
          <h3 className="story">Sources</h3>
          <div className="orr-filters" role="tablist" aria-label="Filter by review status">
            {FILTERS.map(f => <button key={f.value} type="button" role="tab" aria-selected={status === f.value}
              className={`orr-filter${status === f.value ? ' is-active' : ''}`}
              onClick={() => { setStatus(f.value); setPage(0); }} data-testid={`filter-${f.value}`}>{f.label}</button>)}
          </div>
        </div>
        {data.findings.length === 0
          ? <div className="orr-empty" data-testid="empty-research">
              <strong>{status === 'pending' ? 'Nothing waiting for review.' : status === 'published' ? 'No releases published automatically yet.' : status === 'approved' ? 'No sources kept yet.' : 'No dismissed sources.'}</strong>
              <p>{status === 'pending' ? "Run today's search to look for new release articles." : status === 'published' ? 'Qualified releases will appear here after automatic publication.' : 'Sources you review will collect here.'}</p>
            </div>
          : <ul className="orr-findings">{data.findings.map(f =>
              <FindingCard key={f.id} f={f} busy={busyId === f.id} error={reviewErrors[f.id]} onReview={s => void doReview(f.id, s)} />)}</ul>}
        {total > RESEARCH_PAGE_SIZE && <nav className="orr-pager" aria-label="Research pages">
          <button type="button" className="button-quiet" disabled={page === 0 || isFetching} onClick={() => setPage(p => p - 1)} data-testid="button-prev-page">Previous</button>
          <span data-testid="text-page">Page {page + 1} of {pages} ({total} sources)</span>
          <button type="button" className="button-quiet" disabled={page + 1 >= pages || isFetching} onClick={() => setPage(p => p + 1)} data-testid="button-next-page">Next</button>
        </nav>}
      </div>
    </>}
  </section>;
}
