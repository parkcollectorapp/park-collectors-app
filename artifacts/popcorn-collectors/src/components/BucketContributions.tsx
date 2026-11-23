import { useRef, useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'wouter';
import { Camera, LoaderCircle, LockKeyhole, ShieldCheck, Sparkles } from 'lucide-react';
import {
  useGetBucketContributions, useSubmitBucketContribution, useRequestContributionUpload, useGetMyContributions,
  getGetBucketContributionsQueryKey, getGetMyContributionsQueryKey, getGetContributionReviewQueueQueryKey,
} from '@workspace/api-client-react';
import type { Bucket, ContributionUploadInputContentType } from '@workspace/api-client-react';
import './contributions.css';

const basePath = import.meta.env.BASE_URL.replace(/\/$/, '');
export function photoSrc(url: string) { return url.startsWith('/') ? `${basePath}${url}` : url; }
const allowed = ['image/jpeg', 'image/png', 'image/webp'];
const maxSize = 8 * 1024 * 1024;
export const statusLabel = { pending: 'Awaiting review', approved: 'Approved', rejected: 'Not approved' } as const;

export function BucketContributions({ bucket, signedIn }: { bucket: Bucket; signedIn: boolean }) {
  const qc = useQueryClient();
  const pub = useGetBucketContributions(bucket.id, { query: { queryKey: getGetBucketContributionsQueryKey(bucket.id), enabled: !!bucket.id, refetchInterval: 30_000 } });
  const mine = useGetMyContributions({ query: { queryKey: getGetMyContributionsQueryKey(), enabled: signedIn, refetchInterval: 30_000 } });
  const submit = useSubmitBucketContribution();
  const requestUpload = useRequestContributionUpload();
  const [releaseId, setReleaseId] = useState(bucket.releases[0]?.id ?? '');
  const [text, setText] = useState('');
  const [memory, setMemory] = useState({ dateAcquired: '', purchasedAt: '', pricePaid: '', companions: '', favoriteMemory: '' });
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const releaseName = (id: string) => { const r = bucket.releases.find(x => x.id === id); return r ? `${r.destination} · ${r.park}` : ''; };
  const myHere = (mine.data || []).filter(c => c.bucketId === bucket.id);
  const approved = pub.data || [];

  const pick = (f?: File) => {
    setError(''); setDone('');
    if (!f) { setFile(null); return; }
    if (!allowed.includes(f.type)) { setError('Photos must be JPEG, PNG, or WebP.'); setFile(null); if (fileRef.current) fileRef.current.value = ''; return; }
    if (f.size > maxSize) { setError('Photos must be 8 MB or smaller.'); setFile(null); if (fileRef.current) fileRef.current.value = ''; return; }
    setFile(f);
  };
  const onSubmit = async (e: FormEvent) => {
    e.preventDefault(); setError(''); setDone('');
    const memoryLines = [
      memory.dateAcquired && `Date Acquired: ${memory.dateAcquired}`,
      memory.purchasedAt.trim() && `Purchased At: ${memory.purchasedAt.trim()}`,
      memory.pricePaid.trim() && `Price Paid: ${memory.pricePaid.trim()}`,
      memory.companions.trim() && `Who Was With You: ${memory.companions.trim()}`,
      memory.favoriteMemory.trim() && `${bucket.id === '367' ? "Favorite Mickey's Very Merry Christmas Party Memory" : bucket.id === '368' ? 'Favorite Walt Disney World Christmas or Toy Story Memory' : bucket.id === '369' ? 'Favorite EPCOT Holiday Memory' : 'Favorite Memory'}: ${memory.favoriteMemory.trim()}`,
    ].filter(Boolean);
    const information = [memoryLines.length ? `Collector's Memory\n${memoryLines.join('\n')}` : '', text.trim()].filter(Boolean).join('\n\n');
    if (!information && !file) { setError('Add some information, a photo, or both.'); return; }
    if (information.length > 4000) { setError('Please keep your memory and additional information within 4,000 characters combined. Your entries have not been changed.'); return; }
    setBusy(true);
    try {
      let photoUploadId: string | undefined;
      if (file) {
        const up = await requestUpload.mutateAsync({ data: { contentType: file.type as ContributionUploadInputContentType, size: file.size, purpose: 'contribution' } });
        const res = await fetch(up.uploadUrl, { method: 'PUT', credentials: 'omit', headers: { 'Content-Type': file.type }, body: file });
        if (!res.ok) throw new Error('The photo upload did not finish. Your details are still here, so please try again.');
        photoUploadId = up.uploadId;
      }
      // A regional history-only entry is not a standalone database bucket.
      const historyOnlyRelease = releaseId.startsWith(`${bucket.id}-`);
      const submissionInformation = historyOnlyRelease
        ? [`Park release: ${releaseName(releaseId)}`, information].filter(Boolean).join('\n\n') : information;
      if (submissionInformation.length > 4000) throw new Error('The photo or information exceeds the submission limit. Please shorten your information and try again.');
      await submit.mutateAsync({ id: historyOnlyRelease ? bucket.id : releaseId || bucket.id, data: { ...(submissionInformation ? { information: submissionInformation } : {}), ...(photoUploadId ? { photoUploadId } : {}) } });
      setText(''); setFile(null); if (fileRef.current) fileRef.current.value = '';
      setMemory({ dateAcquired: '', purchasedAt: '', pricePaid: '', companions: '', favoriteMemory: '' });
      setDone('Thank you. Your submission is waiting for the owner to review it.');
      void qc.invalidateQueries({ queryKey: getGetMyContributionsQueryKey() });
      void qc.invalidateQueries({ queryKey: getGetBucketContributionsQueryKey(bucket.id) });
      void qc.invalidateQueries({ queryKey: getGetContributionReviewQueueQueryKey() });
    } catch (err) {
      setError(err instanceof Error && err.message.startsWith('The photo') ? err.message : 'We could not send your submission. Your details are still here, so please try again.');
    } finally { setBusy(false); }
  };

  return <section className="contrib-section surface" aria-labelledby="contrib-title" data-testid="section-contributions">
    <div className="eyebrow"><Sparkles size={14} /> FROM FELLOW COLLECTORS</div>
    <h2 id="contrib-title" className="story">Collector notes and photos</h2>
    <p className="intro-copy">Approved information and photos shared by members. Catalog details above are unchanged.</p>
    {pub.isLoading ? <div className="loading-grid"><div className="skeleton skeleton-wide" /></div>
      : pub.isError ? <div className="contrib-alert" role="alert">Collector notes could not load. <button className="small-action" type="button" onClick={() => void pub.refetch()}>Try again</button></div>
      : approved.length ? <div className="contrib-gallery">{approved.map(c => <article className="contrib-card" key={c.id} data-testid={`card-contribution-${c.id}`}>
          {c.photoUrl && <img src={photoSrc(c.photoUrl)} alt={`Collector photo of ${bucket.name}`} loading="lazy" />}
          <div className="contrib-card-body">{bucket.releases.length > 1 && releaseName(c.releaseId) && <span className="contrib-release">{releaseName(c.releaseId)}</span>}{c.information && <p style={{ whiteSpace: 'pre-wrap' }}>{c.information}</p>}<small>{new Date(c.createdAt).toLocaleDateString()}</small></div>
        </article>)}</div>
      : <p className="contrib-empty">No approved collector notes yet. Be the first to share what you know.</p>}

    <div className="gold-line contrib-divider" />
    {!signedIn ? <div className="contrib-signin"><LockKeyhole size={20} /><div><strong>Know something about this bucket?</strong><p>Sign in to share information or a photo with the owner for review.</p></div><Link href="/sign-in" className="button-gold" data-testid="link-contrib-signin">Sign in to contribute</Link></div> : <>
      <h3 className="story contrib-sub">Share what you know</h3>
      <div className="contrib-notice"><ShieldCheck size={16} /><span>Your information and photos become public only after the owner approves them. Your name and contact details are never published. Submit only photos you took or have permission to share.</span></div>
      <form className="form-stack contrib-form" onSubmit={e => void onSubmit(e)}>
        {bucket.releases.length > 1 && <label>Park release<select className="input-night" value={releaseId} onChange={e => setReleaseId(e.target.value)} disabled={busy} data-testid="select-contrib-release">{bucket.releases.map(r => <option key={r.id} value={r.id}>{r.destination} · {r.park} ({r.year})</option>)}</select></label>}
        <fieldset disabled={busy} className="form-stack" style={{ border: '1px solid rgba(224,193,110,.35)', borderRadius: 12, padding: 16 }}>
          <legend className="story">Collector's Memory</legend>
          <p className="intro-copy">Optional. Include only details you are comfortable sharing with other members after owner approval. Your private collection purchase details are separate.</p>
          <label>Date Acquired<input className="input-night" type="date" value={memory.dateAcquired} onChange={e => setMemory({ ...memory, dateAcquired: e.target.value })} /></label>
          <label>Purchased At<input className="input-night" maxLength={200} value={memory.purchasedAt} onChange={e => setMemory({ ...memory, purchasedAt: e.target.value })} /></label>
          <label>Price Paid<input className="input-night" maxLength={100} value={memory.pricePaid} onChange={e => setMemory({ ...memory, pricePaid: e.target.value })} placeholder="e.g. $35.00" /></label>
          <label>Who Was With You<input className="input-night" maxLength={200} value={memory.companions} onChange={e => setMemory({ ...memory, companions: e.target.value })} /></label>
          <label>{bucket.id === '367' ? "Favorite Mickey's Very Merry Christmas Party Memory" : bucket.id === '368' ? 'Favorite Walt Disney World Christmas or Toy Story Memory' : bucket.id === '369' ? 'Favorite EPCOT Holiday Memory' : 'Favorite Memory'}<textarea className="input-night" rows={4} maxLength={2000} value={memory.favoriteMemory} onChange={e => setMemory({ ...memory, favoriteMemory: e.target.value })} /></label>
        </fieldset>
        <label>Information<textarea className="input-night" rows={4} maxLength={4000} value={text} onChange={e => setText(e.target.value)} disabled={busy} placeholder="Release details, where you found it, variations you noticed" data-testid="input-contrib-information" /></label>
        <label>Photo (optional, JPEG, PNG, or WebP up to 8 MB)<span className="contrib-file"><Camera size={16} /><input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" onChange={e => pick(e.target.files?.[0])} disabled={busy} data-testid="input-contrib-photo" /></span>{file && <small className="contrib-filename">{file.name}</small>}</label>
        {error && <p className="form-error" role="alert" data-testid="text-contrib-error">{error}</p>}
        {done && <p className="success-message" role="status" data-testid="text-contrib-success">{done}</p>}
        <button className="button-gold form-submit" disabled={busy} data-testid="button-contrib-submit">{busy ? <><LoaderCircle size={16} className="contrib-spin" /> Sending…</> : 'Send for review'}</button>
      </form>
      <h3 className="story contrib-sub">Your submissions</h3>
      {mine.isLoading ? <div className="skeleton skeleton-wide" /> : mine.isError ? <div className="contrib-alert" role="alert">Your submissions could not load. <button className="small-action" type="button" onClick={() => void mine.refetch()}>Try again</button></div>
        : myHere.length ? <div className="contrib-mine">{myHere.map(c => <article key={c.id} className="contrib-mine-row" data-testid={`row-my-contribution-${c.id}`}>
            {c.photoUrl && <img src={photoSrc(c.photoUrl)} alt="Your submitted photo, private preview" />}
            <div><span className={`contrib-status status-${c.status}`}>{statusLabel[c.status]}</span>{bucket.releases.length > 1 && <span className="contrib-release">{c.destination} · {c.park}</span>}{c.information && <p>{c.information}</p>}{c.reviewNote && <p className="contrib-review-note">Owner note: {c.reviewNote}</p>}<small>Sent {new Date(c.createdAt).toLocaleDateString()}</small></div>
          </article>)}</div>
        : <p className="contrib-empty">You have not sent anything for this bucket yet.</p>}
    </>}
  </section>;
}
