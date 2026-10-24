import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { LoaderCircle, Upload } from 'lucide-react';
import {
  useGetAdminDesigns, useImportCatalog,
  type CatalogBucketInput,
} from '@workspace/api-client-react';
import './catalog-import.css';

export function CatalogImportPanel() {
  const mutation = useImportCatalog();
  const catalog = useGetAdminDesigns();
  const qc = useQueryClient();
  const [staged, setStaged] = useState<{ name: string; buckets: CatalogBucketInput[] } | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [reading, setReading] = useState(false);
  const [message, setMessage] = useState('');
  const busy = reading || mutation.isPending;
  const known = (catalog.data ?? []).flatMap(design => design.releases);
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
  const candidates = (staged?.buckets ?? []).filter(bucket =>
    bucket.releaseDate && bucket.releaseDate > today &&
    !known.some(release => release.id === String(bucket.id) || release.name === bucket.name));
  const canReview = !!catalog.data && !catalog.isError && !catalog.isFetching;

  async function choose(file?: File) {
    if (!file || busy) return;
    setStaged(null); setSelected([]); setMessage(''); setReading(true);
    try {
      const parsed: unknown = JSON.parse(await file.text());
      // Never trust confirmation flags supplied inside an uploaded JSON file.
      const rows: unknown = Array.isArray(parsed) ? parsed : (parsed as { buckets?: unknown } | null)?.buckets;
      if (!Array.isArray(rows) || !rows.length ||
          !rows.every(row => row && (typeof row.id === 'string' || typeof row.id === 'number') &&
            typeof row.name === 'string' && row.name.trim() &&
            typeof row.year === 'number' && typeof row.destination === 'string' &&
            typeof row.park === 'string')) {
        throw new Error('Choose a nonempty JSON array of bucket records with id, name, year, destination and park.');
      }
      setStaged({ name: file.name, buckets: rows as CatalogBucketInput[] });
      await catalog.refetch();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not read that file.');
    } finally {
      setReading(false);
    }
  }

  function save() {
    if (!staged || busy) return;
    setMessage('');
    const confirmed = canReview
      ? selected.filter(id => candidates.some(bucket => String(bucket.id) === id))
      : [];
    mutation.mutate({
      data: { buckets: staged.buckets, confirmedNewDesignReleaseIds: confirmed },
    }, {
      onSuccess: result => {
        setStaged(null); setSelected([]);
        setMessage(`Import complete: ${result.catalogCount} designs from ${result.releaseCount} release records. ${
          confirmed.length ? 'Alerts were requested only for your confirmed new designs; the server also excludes known repeats.' : 'No email alerts were requested.'
        }`);
        void qc.invalidateQueries();
      },
      onError: () => {
        // A lost response might follow a committed import: do not re-request emails.
        setSelected([]);
        setMessage('The import could not be confirmed. Refresh the catalog to check whether it saved before retrying. Email selections have been cleared.');
        void catalog.refetch();
      },
    });
  }

  return <section className="import-panel surface">
    <div className="import-icon"><Upload /></div>
    <div className="catalog-import-content">
      <div className="eyebrow">REAL RECORDS ONLY</div>
      <h2 className="story">Import the catalog</h2>
      <p>Choose actual bucket records, then review before saving. Uploading a file alone never imports records or sends emails.</p>
      <label className="button-gold file-button">Choose JSON file
        <input aria-label="Choose catalog JSON file" type="file" accept="application/json,.json"
          disabled={busy} onChange={e => {
            const file = e.currentTarget.files?.[0];
            e.currentTarget.value = '';
            void choose(file);
          }} />
      </label>
      {busy && <span className="inline-progress"><LoaderCircle size={16} /> {reading ? 'Reading file…' : 'Importing…'}</span>}
      {staged && <div className="catalog-import-review" aria-label="Review catalog import">
        <h3 className="story">Review {staged.name}</h3>
        <p>{staged.buckets.length} release records ready to import.</p>
        <h3 className="story">New-design email confirmations</h3>
        <p><strong>Leave re-releases unchecked, even when their names differ.</strong> A new park, date, strap or renamed listing does not by itself make a new physical bucket design. Compare with the existing catalog first.</p>
        <p>All boxes start off. You can import without sending any emails. Known matching names and existing release IDs are excluded automatically.</p>
        {!canReview ? <p role="alert">Catalog checks are unavailable or refreshing. Email requests are disabled; you can still import without emails. <button className="button-quiet" disabled={busy} onClick={() => { setSelected([]); void catalog.refetch(); }}>Retry catalog checks</button></p>
          : candidates.length ? <div className="catalog-import-candidates">
            {candidates.map((bucket, index) => <label className="catalog-import-confirmation" key={`${bucket.id}-${index}`}>
              <input type="checkbox" disabled={busy}
                checked={selected.includes(String(bucket.id))}
                onChange={e => setSelected(ids => e.target.checked
                  ? [...ids, String(bucket.id)] : ids.filter(id => id !== String(bucket.id)))} />
              <span>I confirm <strong>{bucket.name}</strong> is a genuinely new physical design, never previously released at any park.
                <small>{bucket.destination} · {bucket.park} · {bucket.releaseDate}</small>
              </span>
            </label>)}
          </div> : <p>No new upcoming records are eligible for email confirmation in this file.</p>}
        <div className="catalog-import-actions">
          <button className="button-gold" disabled={busy} onClick={save}>
            {selected.length && canReview ? 'Import and request confirmed new-design alerts' : 'Import without email alerts'}
          </button>
          <button className="button-quiet" disabled={busy} onClick={() => {
            setStaged(null); setSelected([]); setMessage('');
          }}>Cancel import</button>
        </div>
      </div>}
      {message && <p role="status" className="import-result">{message}</p>}
    </div>
  </section>;
}
