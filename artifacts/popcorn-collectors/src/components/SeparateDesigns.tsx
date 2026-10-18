import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Check, LoaderCircle, Plus, RefreshCw, Search, ShieldCheck, Split, X } from 'lucide-react';
import { useGetAdminDesigns, usePreviewDesignSeparation, useSeparateCatalogDesign } from '@workspace/api-client-react';
import type { Bucket, DesignSeparationGroup } from '@workspace/api-client-react';
import { Photo, ReleaseFull, releaseDate } from './CombineDesigns';

const PAGE = 24;
type Frozen = { source: Bucket; groups: DesignSeparationGroup[]; reviewToken: string; designs: Bucket[] };
type Saved = { sourceName: string; designs: Bucket[] };

function errText(err: unknown, action: string) {
  const status = (err as { status?: number } | null)?.status;
  if (status === 409) return { conflict: true, text: `The catalog changed since this review was prepared, so the ${action} was rejected. Refresh the list and redo the separation and review.` };
  if (status === 401 || status === 403) return { conflict: false, text: 'The server did not confirm owner access for this action.' };
  return { conflict: false, text: action === 'save' ? 'We could not confirm the save. Refresh the catalog to check the result before trying again.' : 'The server could not prepare this preview. Nothing was changed.' };
}

export function SeparateDesigns() {
  const qc = useQueryClient();
  const { data, isLoading, isError, refetch, isFetching } = useGetAdminDesigns();
  const preview = usePreviewDesignSeparation();
  const separate = useSeparateCatalogDesign();
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [source, setSource] = useState<Bucket | null>(null);
  const [groupCount, setGroupCount] = useState(2);
  const [assign, setAssign] = useState<Record<string, number>>({});
  const [display, setDisplay] = useState<Record<number, string>>({});
  const [frozen, setFrozen] = useState<Frozen | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState<{ conflict: boolean; text: string } | null>(null);
  const [saved, setSaved] = useState<Saved | null>(null);
  const pending = preview.isPending || separate.isPending;

  const multi = useMemo(() => (data || []).filter(b => b.releases.length > 1), [data]);
  const filtered = useMemo(() => {
    const terms = search.toLowerCase().split(/\s+/).filter(Boolean);
    if (!terms.length) return multi;
    return multi.filter(b => { const t = [b.name, ...b.releases.flatMap(r => [r.name, r.park, r.destination, r.releaseDate, `${r.year}`, r.notes, r.id])].filter(Boolean).join(' ').toLowerCase(); return terms.every(x => t.includes(x)); });
  }, [multi, search]);

  const groupIdx = Array.from({ length: groupCount }, (_, i) => i);
  const members = (i: number) => source ? source.releases.filter(r => assign[r.id] === i) : [];
  const unassigned = source ? source.releases.filter(r => assign[r.id] === undefined) : [];
  const ready = !!source && !unassigned.length && groupIdx.every(i => members(i).length > 0 && members(i).some(r => r.id === display[i]));

  const invalidateReview = () => { setFrozen(null); setConfirmed(false); setError(null); };
  const reset = () => { setSource(null); setGroupCount(2); setAssign({}); setDisplay({}); invalidateReview(); };
  const choose = (b: Bucket) => { setSaved(null); reset(); setSource(b); };
  const setRelease = (id: string, g: number) => { invalidateReview(); setAssign(a => ({ ...a, [id]: g })); setDisplay(d => { const n = { ...d }; for (const k of Object.keys(n)) if (n[+k] === id && +k !== g) delete n[+k]; return n; }); };
  const addGroup = () => { invalidateReview(); setGroupCount(c => c + 1); };
  const removeGroup = (g: number) => {
    invalidateReview();
    setAssign(a => { const n: Record<string, number> = {}; for (const [k, v] of Object.entries(a)) if (v !== g) n[k] = v > g ? v - 1 : v; return n; });
    setDisplay(d => { const n: Record<number, string> = {}; for (const [k, v] of Object.entries(d)) { const i = +k; if (i !== g) n[i > g ? i - 1 : i] = v; } return n; });
    setGroupCount(c => c - 1);
  };

  const requestPreview = () => {
    if (!source || !ready || pending) return;
    const snap = source;
    const groups = groupIdx.map(i => ({ canonicalId: display[i], releaseIds: members(i).map(r => r.id) }));
    setError(null);
    preview.mutate({ data: { sourceId: snap.id, groups } }, {
      onSuccess: res => { setFrozen({ source: snap, groups, reviewToken: res.reviewToken, designs: res.designs }); setConfirmed(false); },
      onError: err => setError(errText(err, 'preview')),
    });
  };
  const save = () => {
    if (!frozen || !confirmed || pending) return;
    setError(null);
    const f = frozen;
    separate.mutate({ data: { sourceId: f.source.id, groups: f.groups, reviewToken: f.reviewToken, confirmed: true } }, {
      onSuccess: designs => { setSaved({ sourceName: f.source.name, designs }); reset(); void qc.invalidateQueries(); },
      onError: err => setError(errText(err, 'save')),
    });
  };
  const refreshAndRedo = () => { reset(); void refetch(); };

  const errorBanner = error && <div className={`cd-banner ${error.conflict ? 'cd-warn' : 'cd-error'}`} role="alert" data-testid="status-separate-error"><ShieldCheck size={17} /><div>{error.text}</div>{error.conflict && <button className="button-quiet" onClick={refreshAndRedo} data-testid="button-refresh-redo-separation"><RefreshCw size={14} /> Refresh &amp; redo</button>}</div>;

  return <section className="combine-designs" id="separate-designs" data-testid="section-separate-designs">
    <div className="cd-head surface">
      <div className="import-icon"><Split /></div>
      <div>
        <div className="eyebrow">OWNER-REVIEWED ONLY</div>
        <h2 className="story">Separate a combined design</h2>
        <p>Split one grouped entry back into <strong>two or more designs</strong> when its releases are not the same physical bucket. Every release keeps its original name, photo and details — nothing is renamed and no new identities are invented. Listings keep their original release references, old release links open their resulting group, and unique-design counts rise by the number of groups minus one.</p>
      </div>
    </div>

    {saved && <div className="cd-banner cd-success surface" role="status" data-testid="status-separate-success"><Check size={18} /><div><strong>Saved.</strong> <em className="story">{saved.sourceName}</em> is now {saved.designs.length} designs: {saved.designs.map(d => `${d.name} (${d.releases.length} ${d.releases.length === 1 ? 'release' : 'releases'})`).join('; ')}.</div><button className="icon-only" onClick={() => setSaved(null)} aria-label="Dismiss" data-testid="button-dismiss-separate-success"><X size={16} /></button></div>}

    {isLoading ? <div className="loading-grid" aria-label="Loading designs"><div className="skeleton skeleton-wide" /><div className="skeleton" /></div>
      : isError ? <div className="empty-panel"><ShieldCheck size={26} /><h3 className="story">Designs could not load</h3><p>The owner design list did not open.</p><button className="button-quiet" onClick={() => void refetch()} data-testid="button-retry-separate">Try again</button></div>
      : !source ? (!multi.length ? <div className="empty-panel"><div className="empty-icon"><Split size={24} /></div><h3 className="story">Nothing to separate</h3><p>Only entries with more than one release can be separated.</p></div> : <>
        <div className="cd-tools surface">
          <label className="search-field"><Search size={18} /><input value={search} onChange={e => { setSearch(e.target.value); setLimit(PAGE); }} placeholder="Search grouped entries by name, park, date, notes, release ID…" aria-label="Search grouped designs" data-testid="input-separate-search" /></label>
          <p className="cd-hint">Only entries with multiple releases are shown. Choose one to divide.</p>
        </div>
        <div className="results-meta"><span>{filtered.length} of {multi.length} grouped entries</span>{isFetching && <span><LoaderCircle size={12} className="cd-spin" /> Refreshing</span>}</div>
        {filtered.length ? <div className="cd-grid">{filtered.slice(0, limit).map(b => <button type="button" key={b.id} className="cd-design surface" onClick={() => choose(b)} data-testid={`button-separate-design-${b.id}`}>
          <span className="cd-check" />
          <Photo url={b.imageUrl} alt={b.name} />
          <span className="cd-design-body">
            <strong className="story">{b.name}</strong>
            <span className="cd-meta">{b.releases.length} releases</span>
            <span className="cd-members">{b.releases.map(r => <span key={r.id} className="cd-member">{r.imageUrl ? <img src={r.imageUrl} alt="" loading="lazy" /> : <i />}<span>{releaseDate(r)} · {r.park || r.destination}</span></span>)}</span>
          </span>
        </button>)}</div> : <div className="empty-panel"><div className="empty-icon"><Search size={22} /></div><h3 className="story">No matching entries</h3><button className="button-quiet" onClick={() => setSearch('')} data-testid="button-clear-separate-search">Clear search</button></div>}
        {filtered.length > limit && <div className="cd-more"><button className="button-quiet" onClick={() => setLimit(l => l + PAGE)} data-testid="button-show-more-separate">Show {Math.min(PAGE, filtered.length - limit)} more</button></div>}
      </>)
      : !frozen ? <div className="cd-review">
        <div className="cd-review-head"><button className="back-link cd-back" onClick={reset} disabled={pending} data-testid="button-separate-back"><ArrowLeft size={15} /> Back to entries</button><span className="eyebrow">STEP 2 · ASSIGN {source.releases.length} RELEASES OF “{source.name}”</span></div>
        <p className="cd-hint">Assign every release to a group. Each group needs at least one release and an explicitly chosen display release (its name and photo).</p>
        <fieldset className="cd-review-list" disabled={pending}>
          <legend className="sr-only">Assign releases to groups</legend>
          {source.releases.map(r => <div key={r.id} className="cd-group">
            <ReleaseFull r={r} />
            <label className="cd-canonical">Group&nbsp;<select value={assign[r.id] ?? ''} onChange={e => setRelease(r.id, Number(e.target.value))} data-testid={`select-group-${r.id}`}><option value="" disabled>Choose a group…</option>{groupIdx.map(i => <option key={i} value={i}>Group {i + 1}</option>)}</select></label>
          </div>)}
        </fieldset>
        <fieldset className="cd-review-list" disabled={pending}>
          <legend className="sr-only">Choose display release per group</legend>
          {groupIdx.map(i => <div key={i} className="cd-group" data-testid={`group-separate-${i}`}>
            <div className="cd-group-title">Group <strong>{i + 1}</strong> · {members(i).length} {members(i).length === 1 ? 'release' : 'releases'}{groupCount > 2 && <button className="clear-button" onClick={() => removeGroup(i)} data-testid={`button-remove-group-${i}`}>Remove group</button>}</div>
            {members(i).length ? members(i).map(r => <label key={r.id} className="cd-canonical"><input type="radio" name={`separate-display-${i}`} checked={display[i] === r.id} onChange={() => { invalidateReview(); setDisplay(d => ({ ...d, [i]: r.id })); }} data-testid={`radio-display-${i}-${r.id}`} /> Display: {r.name} · {releaseDate(r)} · {r.park || r.destination} (ID {r.id})</label>) : <p className="cd-muted">No releases assigned yet.</p>}
          </div>)}
          <button className="button-quiet" onClick={addGroup} disabled={groupCount >= source.releases.length} data-testid="button-add-group"><Plus size={14} /> Add group</button>
        </fieldset>
        <div className="cd-confirm surface">
          {errorBanner}
          <div className="cd-confirm-actions">
            <button className="button-quiet" onClick={reset} disabled={pending} data-testid="button-cancel-separate">Cancel</button>
            <button className="button-gold" onClick={requestPreview} disabled={!ready || pending} data-testid="button-preview-separate">{preview.isPending ? <><LoaderCircle size={16} className="cd-spin" /> Preparing preview…</> : <>Preview separation <ArrowRight size={16} /></>}</button>
          </div>
          {!ready && <p className="cd-muted">{unassigned.length ? `${unassigned.length} release${unassigned.length === 1 ? '' : 's'} still unassigned.` : 'Every group needs a release and a chosen display release.'}</p>}
        </div>
      </div>
      : <div className="cd-review">
        <div className="cd-review-head"><button className="back-link cd-back" onClick={invalidateReview} disabled={pending} data-testid="button-back-to-assign"><ArrowLeft size={15} /> Back to editing</button><span className="eyebrow">STEP 3 · REVIEW {frozen.designs.length} RESULTING DESIGNS</span></div>
        <p className="cd-hint">This is the server's preview, frozen at the moment it was prepared. Background refreshes will not change it; any edit discards it.</p>
        <div className="cd-review-list">
          {frozen.designs.map((d, i) => <div key={d.id} className="cd-group" data-testid={`card-separate-result-${d.id}`}>
            <div className="cd-group-title">Resulting design {i + 1}: <strong>{d.name}</strong> · display release ID {d.id} · {d.releases.length} {d.releases.length === 1 ? 'release' : 'releases'}</div>
            {d.releases.map(r => <ReleaseFull key={r.id} r={r} chosen={r.id === d.id} />)}
          </div>)}
        </div>
        <div className="cd-confirm surface">
          <div className="cd-hint">
            <p><strong>How collector selections carry over:</strong></p>
            <ul>
              <li>Each release's original owned and wishlist flags stay unchanged.</li>
              <li>Selections members made while these releases were combined applied to every release, so they carry to <strong>all</strong> resulting groups.</li>
              <li>Earlier choices that were never touched while combined stay with their original releases.</li>
              <li>The app cannot tell which variant a member meant — members can refine their own choices afterward.</li>
              <li>No choices are deleted, listings keep their original release references, and old release links open the resulting group.</li>
            </ul>
          </div>
          <label className="confirm-check"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} disabled={pending} data-testid="checkbox-confirm-separate" /><span>I have reviewed every resulting group's photos and details and understand that selections made while combined will appear on <strong>all {frozen.designs.length} resulting designs</strong>. Unique-design counts will increase by {frozen.designs.length - 1}.</span></label>
          {errorBanner}
          <div className="cd-confirm-actions">
            <button className="button-quiet" onClick={reset} disabled={pending} data-testid="button-cancel-separate-review">Cancel</button>
            <button className="button-gold" onClick={save} disabled={!confirmed || pending} data-testid="button-confirm-separate">{separate.isPending ? <><LoaderCircle size={16} className="cd-spin" /> Separating…</> : <><Split size={16} /> Confirm separation into {frozen.designs.length} designs</>}</button>
          </div>
        </div>
      </div>}
  </section>;
}
