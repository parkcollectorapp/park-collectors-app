import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Check, Layers, LoaderCircle, RefreshCw, Search, ShieldCheck, Sparkles, X } from 'lucide-react';
import { useGetAdminDesigns, useCombineCatalogDesigns } from '@workspace/api-client-react';
import type { Bucket, BucketRelease } from '@workspace/api-client-react';
import '../combine-designs.css';
import { DesignHistory } from './DesignHistory';
import { SeparateDesigns } from './SeparateDesigns';

const PAGE = 24;

function haystack(b: Bucket) {
  const parts: Array<string | number | null> = [b.name, b.year, b.destination, b.park, b.notes, b.verification, b.releaseDate, ...b.characters, ...b.seasons, ...b.festivals];
  for (const r of b.releases) parts.push(r.name, r.year, r.releaseDate, r.destination, r.park, r.notes, r.verification, r.datePrecision, ...r.characters, ...r.seasons, ...r.festivals);
  return parts.filter(Boolean).join(' ').toLowerCase();
}

export function releaseDate(r: BucketRelease) {
  if (!r.releaseDate) return `${r.year}`;
  const d = new Date(r.releaseDate);
  return isNaN(d.getTime()) ? r.releaseDate : `${d.toLocaleDateString(undefined, { timeZone: 'UTC' })}${r.datePrecision && r.datePrecision !== 'exact' ? ` (${r.datePrecision})` : ''}`;
}

export function Photo({ url, alt }: { url: string | null; alt: string }) {
  return <div className="cd-photo">{url ? <img src={url} alt={alt} loading="lazy" /> : <span><Sparkles size={16} />No photo</span>}</div>;
}

function Tags({ label, values }: { label: string; values: string[] }) {
  if (!values.length) return null;
  return <div className="cd-tags"><span>{label}</span>{values.map(v => <i key={v}>{v}</i>)}</div>;
}

export function ReleaseFull({ r, chosen, onChoose, disabled }: { r: BucketRelease; chosen?: boolean; onChoose?: () => void; disabled?: boolean }) {
  return <article className={`cd-release ${chosen ? 'cd-chosen' : ''}`} data-testid={`card-review-release-${r.id}`}>
    <Photo url={r.imageUrl} alt={r.name} />
    <div className="cd-release-body">
      <strong className="story">{r.name}</strong>
      <p className="cd-meta">{releaseDate(r)} · {r.destination}{r.park ? ` · ${r.park}` : ''}</p>
      <p className="cd-id">Release ID {r.id}</p>
      <Tags label="Characters" values={r.characters} />
      <Tags label="Seasons" values={r.seasons} />
      <Tags label="Festivals" values={r.festivals} />
      <p className="cd-notes">{r.notes || <em>No notes recorded.</em>}</p>
      <p className="cd-verify"><ShieldCheck size={13} /> {r.verification || 'No verification recorded'}</p>
      {onChoose && <label className="cd-canonical"><input type="radio" name="canonical" checked={!!chosen} onChange={onChoose} disabled={disabled} data-testid={`radio-canonical-${r.id}`} /> Use as the display entry (name &amp; photo)</label>}
    </div>
  </article>;
}

type Saved = { bucket: Bucket; groups: number; releases: number };

export function CombineDesigns() {
  const qc = useQueryClient();
  const { data, isLoading, isError, refetch, isFetching } = useGetAdminDesigns();
  const combine = useCombineCatalogDesigns();
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [selected, setSelected] = useState<string[]>([]);
  const [step, setStep] = useState<'pick' | 'review'>('pick');
  const [reviewGroups, setReviewGroups] = useState<Bucket[]>([]);
  const [canonical, setCanonical] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState<{ conflict: boolean; text: string } | null>(null);
  const [saved, setSaved] = useState<Saved | null>(null);
  const pending = combine.isPending;

  const designs = data || [];
  const index = useMemo(() => designs.map(b => ({ b, text: haystack(b) })), [designs]);
  const filtered = useMemo(() => {
    const terms = search.toLowerCase().split(/\s+/).filter(Boolean);
    return terms.length ? index.filter(x => terms.every(t => x.text.includes(t))).map(x => x.b) : designs;
  }, [index, designs, search]);
  // Freeze the reviewed records: a focus/background refetch must not silently
  // add releases after the owner has checked the confirmation box.
  const chosenGroups = step === 'review' ? reviewGroups : designs.filter(b => selected.includes(b.id));
  const allReleases = chosenGroups.flatMap(b => b.releases);
  const releaseIds = Array.from(new Set(allReleases.map(r => r.id)));

  const toggle = (id: string) => { if (pending) return; setSaved(null); setSelected(s => s.includes(id) ? s.filter(x => x !== id) : [...s, id]); };
  const reset = () => { setSelected([]); setReviewGroups([]); setStep('pick'); setCanonical(''); setConfirmed(false); setError(null); };
  const toReview = () => { if (chosenGroups.length < 2) return; setReviewGroups(chosenGroups); setCanonical(''); setConfirmed(false); setError(null); setStep('review'); window.scrollTo({ top: (document.getElementById('combine-designs')?.offsetTop ?? 0) - 20, behavior: 'smooth' }); };
  const submit = () => {
    if (pending || !confirmed || !canonical || releaseIds.length < 2) return;
    setError(null);
    const groups = chosenGroups.length;
    combine.mutate({ data: { releaseIds, canonicalId: canonical, confirmedIdentical: true } }, {
      onSuccess: bucket => { setSaved({ bucket, groups, releases: releaseIds.length }); reset(); void qc.invalidateQueries(); },
      onError: err => {
        const status = (err as { status?: number } | null)?.status;
        if (status === 409) setError({ conflict: true, text: 'The catalog changed since you loaded it (one of these releases was regrouped or removed). Refresh the list and reselect the designs before trying again.' });
        else if (status === 403 || status === 401) setError({ conflict: false, text: 'The server did not confirm owner access for this action.' });
        else setError({ conflict: false, text: 'We could not confirm the save. Refresh the catalog to check the result before trying again.' });
      },
    });
  };
  const refreshAndReselect = () => { reset(); void refetch(); };

  return <section className="combine-designs" id="combine-designs" data-testid="section-combine-designs">
    <div className="cd-head surface">
      <div className="import-icon"><Layers /></div>
      <div>
        <div className="eyebrow">OWNER-CONFIRMED ONLY</div>
        <h2 className="story">Combine identical designs</h2>
        <p>Group catalog entries that are the <strong>same physical bucket</strong> released at different parks or times. Every original release and listing is kept, members who owned or wished for any of them keep that selection on the combined design, and unique-design counts update everywhere. <strong>Correcting a mistaken combination later requires a new owner-reviewed separation.</strong></p>
      </div>
    </div>

    {saved && <div className="cd-banner cd-success surface" role="status" data-testid="status-combine-success"><Check size={18} /><div><strong>Saved.</strong> {saved.groups} entries ({saved.releases} releases) now appear as <em className="story">{saved.bucket.name}</em>, with {saved.bucket.releases.length} recorded releases.</div><button className="icon-only" onClick={() => setSaved(null)} aria-label="Dismiss"><X size={16} /></button></div>}

    {isLoading ? <div className="loading-grid" aria-label="Loading designs"><div className="skeleton skeleton-wide" /><div className="skeleton" /><div className="skeleton" /></div>
      : isError ? <div className="empty-panel"><ShieldCheck size={26} /><h3 className="story">Designs could not load</h3><p>The owner design list did not open.</p><button className="button-quiet" onClick={() => void refetch()}>Try again</button></div>
      : !designs.length ? <div className="empty-panel"><div className="empty-icon"><Layers size={24} /></div><h3 className="story">No designs to combine</h3><p>Import real catalog records first. Nothing is ever pre-filled here.</p></div>
      : step === 'pick' ? <>
        <div className="cd-tools surface">
          <label className="search-field"><Search size={18} /><input value={search} onChange={e => { setSearch(e.target.value); setLimit(PAGE); }} placeholder="Search names, notes, parks, dates, characters, festivals, verification…" aria-label="Search designs" data-testid="input-combine-search" /></label>
          <p className="cd-hint">Search covers every release's metadata. Matches are never suggested automatically — inspect the photos and details yourself.</p>
        </div>
        <div className="results-meta"><span>{filtered.length} of {designs.length} entries</span>{isFetching && <span><LoaderCircle size={12} className="cd-spin" /> Refreshing</span>}</div>
        {filtered.length ? <div className="cd-grid">{filtered.slice(0, limit).map(b => {
          const on = selected.includes(b.id);
          return <button type="button" key={b.id} className={`cd-design surface ${on ? 'cd-on' : ''}`} onClick={() => toggle(b.id)} aria-pressed={on} data-testid={`button-select-design-${b.id}`}>
            <span className="cd-check">{on && <Check size={14} />}</span>
            <Photo url={b.imageUrl} alt={b.name} />
            <span className="cd-design-body">
              <strong className="story">{b.name}</strong>
              <span className="cd-meta">{b.releases.length} {b.releases.length === 1 ? 'release' : 'releases'}{b.releases.length > 1 ? ' · already grouped' : ''}</span>
              <span className="cd-members">{b.releases.map(r => <span key={r.id} className="cd-member">{r.imageUrl ? <img src={r.imageUrl} alt="" loading="lazy" /> : <i />}<span>{releaseDate(r)} · {r.park || r.destination}</span></span>)}</span>
            </span>
          </button>;
        })}</div> : <div className="empty-panel"><div className="empty-icon"><Search size={22} /></div><h3 className="story">No matching entries</h3><p>Try a different word or date.</p><button className="button-quiet" onClick={() => setSearch('')}>Clear search</button></div>}
        {filtered.length > limit && <div className="cd-more"><button className="button-quiet" onClick={() => setLimit(l => l + PAGE)} data-testid="button-show-more-designs">Show {Math.min(PAGE, filtered.length - limit)} more</button></div>}
        <div className="cd-tray surface" data-testid="tray-combine-selection">
          <div><strong>{chosenGroups.length}</strong> entries selected · <strong>{releaseIds.length}</strong> releases{chosenGroups.length < 2 && <span className="cd-muted"> — choose at least 2 entries</span>}</div>
          <div className="cd-tray-actions">{selected.length > 0 && <button className="clear-button" onClick={reset} data-testid="button-clear-selection">Clear</button>}<button className="button-gold" disabled={chosenGroups.length < 2} onClick={toReview} data-testid="button-review-combine">Review releases <ArrowRight size={16} /></button></div>
        </div>
      </>
      : <div className="cd-review">
        <div className="cd-review-head"><button className="back-link cd-back" onClick={() => { setStep('pick'); setError(null); }} disabled={pending} data-testid="button-back-to-selection"><ArrowLeft size={15} /> Back to selection</button><span className="eyebrow">STEP 2 · REVIEW {releaseIds.length} ORIGINAL RELEASES</span></div>
        <p className="cd-hint">Every release from each selected entry is included. Choose which one supplies the combined entry's display name and photo; all others remain in its release history.</p>
        <fieldset className="cd-review-list" disabled={pending}>
          <legend className="sr-only">Choose the display release</legend>
          {chosenGroups.map(g => <div key={g.id} className="cd-group"><div className="cd-group-title">From entry <strong>{g.name}</strong> · {g.releases.length} {g.releases.length === 1 ? 'release' : 'releases'}</div>{g.releases.map(r => <ReleaseFull key={r.id} r={r} chosen={canonical === r.id} onChoose={() => setCanonical(r.id)} disabled={pending} />)}</div>)}
        </fieldset>
        <div className="cd-confirm surface">
          <label className="confirm-check"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} disabled={pending} data-testid="checkbox-confirm-identical" /><span>I have compared the photos and details and confirm these are the <strong>identical physical design</strong>. The owner's exact-name rule applies to matching-name catalog releases; manual combinations still require review. Releases and listings are preserved, owned and wishlist selections are merged, and counts update. Undoing this later requires a new, separately reviewed manual separation.</span></label>
          {error && <div className={`cd-banner ${error.conflict ? 'cd-warn' : 'cd-error'}`} role="alert" data-testid="status-combine-error"><ShieldCheck size={17} /><div>{error.text}</div>{error.conflict && <button className="button-quiet" onClick={refreshAndReselect} data-testid="button-refresh-reselect"><RefreshCw size={14} /> Refresh &amp; reselect</button>}</div>}
          <div className="cd-confirm-actions">
            <button className="button-quiet" onClick={reset} disabled={pending} data-testid="button-cancel-combine">Cancel</button>
            <button className="button-gold" onClick={submit} disabled={pending || !confirmed || !canonical} data-testid="button-confirm-combine">{pending ? <><LoaderCircle size={16} className="cd-spin" /> Combining…</> : <><Layers size={16} /> Confirm combine {releaseIds.length} releases</>}</button>
          </div>
          {!canonical && <p className="cd-muted">Choose a display release above to continue.</p>}
        </div>
      </div>}
    <SeparateDesigns />
    <DesignHistory />
  </section>;
}
