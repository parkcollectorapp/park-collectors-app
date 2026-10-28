import { useEffect, useRef, useState } from 'react';
import { useRequestContributionUpload } from '@workspace/api-client-react';
import type { Listing, ListingInput, ContributionUploadInputContentType } from '@workspace/api-client-react';
import { photoSrc } from './BucketContributions';
import './listing-photos.css';

const allowed = ['image/jpeg', 'image/png', 'image/webp'];

export function ListingPhotos({ listing }: { listing: Listing }) {
  const [selected, setSelected] = useState(0);
  const urls = listing.photoUrls ?? [];
  const index = selected < urls.length ? selected : 0;
  if (!urls.length) return <div className="listing-photo-empty">No photo available</div>;
  return <div className="listing-gallery">
    <img className="listing-main-photo" src={photoSrc(urls[index])} alt={listing.bucketName} loading="lazy" />
    <span className="listing-photo-label">{listing.photoSource === 'upload' ? 'Seller photos' : 'Catalog photo · reference image, not the actual item'}</span>
    {urls.length > 1 && <div className="listing-photo-thumbnails" aria-label="Listing photos">{urls.map((url, i) =>
      <button type="button" key={url} onClick={() => setSelected(i)} aria-label={`View photo ${i + 1}`} aria-pressed={index === i}>
        <img src={photoSrc(url)} alt={`Photo ${i + 1}`} loading="lazy" />
      </button>)}</div>}
  </div>;
}

export function ListingPhotoPicker({ source = 'catalog', photoIds = [], catalogUrl, onChange, onBusy, uploadOnly = false }: {
  source?: ListingInput['photoSource']; photoIds?: string[]; catalogUrl?: string | null; uploadOnly?: boolean;
  onChange: (patch: Pick<ListingInput, 'photoSource' | 'photoIds'>) => void;
  onBusy: (busy: boolean) => void;
}) {
  const request = useRequestContributionUpload();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const objectUrls = useRef<string[]>([]);
  useEffect(() => () => { objectUrls.current.forEach(url => URL.revokeObjectURL(url)); }, []);
  const upload = async (files: File[]) => {
    setError('');
    if (photoIds.length + files.length > 5) { setError('Choose up to five photos in total.'); return; }
    if (files.some(file => !allowed.includes(file.type) || file.size < 1 || file.size > 8 * 1024 * 1024)) {
      setError('Each photo must be a JPEG, PNG, or WebP image no larger than 8 MB.'); return;
    }
    setBusy(true); onBusy(true);
    const ids = [...photoIds];
    try {
      for (const file of files) {
        const result = await request.mutateAsync({ data: { contentType: file.type as ContributionUploadInputContentType, size: file.size } });
        const response = await fetch(result.uploadUrl, { method: 'PUT', credentials: 'omit', headers: { 'Content-Type': file.type }, body: file });
        if (!response.ok) throw new Error('Photo upload failed. Please try uploading that photo again.');
        const preview = URL.createObjectURL(file);
        objectUrls.current.push(preview);
        setPreviews(previous => ({ ...previous, [result.uploadId]: preview }));
        ids.push(result.uploadId);
        onChange({ photoSource: 'upload', photoIds: [...ids] });
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not upload the photo. Please try again.');
    } finally { setBusy(false); onBusy(false); }
  };
  return <fieldset className="listing-photo-picker" disabled={busy}>
    <legend>Listing photos</legend>
    <div className="listing-photo-choices">
      {!uploadOnly && <label><input type="radio" name="listing-photo-source" checked={source === 'catalog'} onChange={() => onChange({ photoSource: 'catalog', photoIds })} /> Use catalog photo</label>}
      <label><input type="radio" name="listing-photo-source" checked={source === 'upload'} onChange={() => onChange({ photoSource: 'upload', photoIds })} /> Upload my own photos</label>
    </div>
    {source === 'catalog' && !uploadOnly ? <>
      {catalogUrl ? <img className="listing-photo-preview" src={photoSrc(catalogUrl)} alt="Selected bucket catalog photo" /> : <p>No catalog photo is available for this bucket. You can upload your own photos instead.</p>}
      <p>Catalog photos are labeled as reference images. Describe your actual bucket’s condition below.</p>
    </> : <>
      <p>Add up to 5 photos of your actual item. JPEG, PNG, or WebP; up to 8 MB each.</p>
      <input type="file" aria-label="Upload listing photos" accept="image/jpeg,image/png,image/webp" multiple disabled={busy || photoIds.length >= 5}
        onChange={event => { const files = Array.from(event.target.files ?? []); event.target.value = ''; void upload(files); }} />
      <div className="listing-photo-thumbnails">{photoIds.map((id, i) => <div key={id}>
        <img src={previews[id] ?? photoSrc(`/api/collectors/listing-photos/${id}`)} alt={`Your item photo ${i + 1}`} />
        <button type="button" className="small-action" onClick={() => onChange({ photoSource: 'upload', photoIds: photoIds.filter(value => value !== id) })} aria-label={`Remove photo ${i + 1}`}>Remove</button>
      </div>)}</div>
      {busy && <p role="status">Uploading photos…</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
    </>}
  </fieldset>;
}
