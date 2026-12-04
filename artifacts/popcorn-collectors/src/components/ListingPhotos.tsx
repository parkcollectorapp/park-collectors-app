import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Search, X } from 'lucide-react';
import { Link } from 'wouter';
import { useRequestContributionUpload } from '@workspace/api-client-react';
import type { Listing, ListingInput, ContributionUploadInputContentType } from '@workspace/api-client-react';
import { photoSrc } from './BucketContributions';
import { marketplacePhotoUrl } from '@/lib/marketplacePhotoUrl';
import './listing-photos.css';

const allowed = ['image/jpeg', 'image/png', 'image/webp'];

export function ListingPhotos({ listing, compact = false, detailHref, detailLabel }: {
  listing: Listing;
  compact?: boolean;
  detailHref?: string;
  detailLabel?: string;
}) {
  const [selected, setSelected] = useState(0);
  const [zoomOpen, setZoomOpen] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const urls = listing.photoUrls ?? [];
  const index = selected < urls.length ? selected : 0;
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (zoomOpen && !dialog.open) dialog.showModal();
    else if (!zoomOpen && dialog.open) dialog.close();
  }, [zoomOpen]);
  useEffect(() => setZoomed(false), [index]);
  if (!urls.length) return <div className="listing-photo-empty">Seller photos required</div>;
  return <div className={`listing-gallery ${compact ? 'listing-gallery-compact' : ''}`}>
    {detailHref ? <Link
      className="listing-main-photo-trigger listing-main-photo-link"
      href={detailHref}
      aria-label={`Open full listing: ${detailLabel ?? listing.bucketName}`}
      data-testid={`link-listing-photo-details-${listing.id}`}
    >
      <img className="listing-main-photo" src={marketplacePhotoUrl(urls[index], compact ? 'thumbnail' : 'full')} alt={listing.bucketName} loading="lazy" decoding="async" />
      <span className="listing-photo-zoom-hint">View full listing</span>
    </Link> : <button
      type="button"
      className="listing-main-photo-trigger"
      onClick={() => setZoomOpen(true)}
      aria-label={`Enlarge photo ${index + 1} of ${urls.length} for ${listing.bucketName}`}
      data-testid={`button-enlarge-listing-photo-${listing.id}`}
    >
      <img className="listing-main-photo" src={marketplacePhotoUrl(urls[index], compact ? 'thumbnail' : 'full')} alt={listing.bucketName} loading="lazy" decoding="async" />
      <span className="listing-photo-zoom-hint">Tap to enlarge</span>
    </button>}
    {!compact && <span className="listing-photo-label">Seller photos</span>}
    {!compact && urls.length > 1 && <div className="listing-photo-thumbnails" aria-label="Listing photos">{urls.map((url, i) =>
      <button type="button" key={url} onClick={() => setSelected(i)} aria-label={`View photo ${i + 1}`} aria-pressed={index === i}>
        <img src={marketplacePhotoUrl(url, 'thumbnail')} alt={`Photo ${i + 1}`} loading="lazy" decoding="async" />
      </button>)}</div>}
    <dialog
      ref={dialogRef}
      className="listing-photo-lightbox"
      aria-label={`Photos of ${listing.bucketName}`}
      onCancel={event => { event.preventDefault(); setZoomOpen(false); }}
      onClick={event => { if (event.target === event.currentTarget) setZoomOpen(false); }}
      onKeyDown={event => {
        if (event.key === 'ArrowRight' && urls.length > 1) setSelected(current => (current + 1) % urls.length);
        if (event.key === 'ArrowLeft' && urls.length > 1) setSelected(current => (current + urls.length - 1) % urls.length);
      }}
      data-testid={`dialog-listing-photo-${listing.id}`}
    >
      <button type="button" className="listing-photo-lightbox-close" onClick={() => setZoomOpen(false)} aria-label="Close enlarged photo" autoFocus>
        <X size={22} aria-hidden="true" />
      </button>
      <button type="button" className="listing-photo-lightbox-zoom" onClick={() => setZoomed(value => !value)} aria-label={zoomed ? 'Fit photo to screen' : 'Zoom in on photo'} aria-pressed={zoomed}>
        <Search size={18} aria-hidden="true" /> {zoomed ? 'Fit' : 'Zoom'}
      </button>
      {urls.length > 1 && <button type="button" className="listing-photo-lightbox-arrow previous" onClick={() => setSelected(current => (current + urls.length - 1) % urls.length)} aria-label="Previous photo">
        <ArrowLeft size={22} aria-hidden="true" />
      </button>}
      <div className={`listing-photo-lightbox-viewport ${zoomed ? 'is-zoomed' : ''}`}>
        <img className="listing-photo-lightbox-image" src={photoSrc(urls[index])} alt={`${listing.bucketName}, photo ${index + 1}`} />
      </div>
      <div className="listing-photo-lightbox-count" aria-live="polite">Photo {index + 1} of {urls.length}</div>
      {urls.length > 1 && <button type="button" className="listing-photo-lightbox-arrow next" onClick={() => setSelected(current => (current + 1) % urls.length)} aria-label="Next photo">
        <ArrowRight size={22} aria-hidden="true" />
      </button>}
    </dialog>
  </div>;
}

export function ListingPhotoPicker({ photoIds = [], onChange, onBusy }: {
  photoIds?: string[];
  onChange: (patch: Pick<ListingInput, 'photoSource' | 'photoIds'>) => void;
  onBusy: (busy: boolean) => void;
}) {
  const request = useRequestContributionUpload();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [activePreviewId, setActivePreviewId] = useState<string | null>(photoIds[0] ?? null);
  const objectUrls = useRef<string[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);
  useEffect(() => () => { objectUrls.current.forEach(url => URL.revokeObjectURL(url)); }, []);
  useEffect(() => {
    setActivePreviewId(current => current && photoIds.includes(current) ? current : photoIds[0] ?? null);
  }, [photoIds]);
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
        const result = await request.mutateAsync({ data: { contentType: file.type as ContributionUploadInputContentType, size: file.size, purpose: 'listing' } });
        const response = await fetch(result.uploadUrl, { method: 'PUT', credentials: 'omit', headers: { 'Content-Type': file.type }, body: file });
        if (!response.ok) throw new Error('Photo upload failed. Please try uploading that photo again.');
        const preview = URL.createObjectURL(file);
        objectUrls.current.push(preview);
        setPreviews(previous => ({ ...previous, [result.uploadId]: preview }));
        setActivePreviewId(result.uploadId);
        ids.push(result.uploadId);
        onChange({ photoSource: 'upload', photoIds: [...ids] });
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not upload the photo. Please try again.');
    } finally { setBusy(false); onBusy(false); }
  };
  const activePreviewIndex = activePreviewId ? photoIds.indexOf(activePreviewId) : -1;
  const activePreviewUrl = activePreviewId ? previews[activePreviewId] ?? photoSrc(`/api/collectors/listing-photos/${activePreviewId}`) : null;
  return <fieldset className="listing-photo-picker" disabled={busy}>
    <legend>Your item photos</legend>
    <p className="listing-photo-guidance">Upload 1–5 clear photos of the exact item you are listing. For best results, lead with a well-lit full-item photo, then add close-ups of details or wear. A plain background helps. Catalog pictures cannot be used as item photos. JPEG, PNG, or WebP; up to 8 MB each.</p>
    <input ref={fileInput} className="listing-photo-file-input" type="file" aria-label="Choose listing photos" tabIndex={-1} accept="image/jpeg,image/png,image/webp" multiple disabled={busy || photoIds.length >= 5}
      onChange={event => { const files = Array.from(event.target.files ?? []); event.target.value = ''; void upload(files); }} />
    <button type="button" className="button-gold listing-photo-upload" onClick={() => fileInput.current?.click()} disabled={busy || photoIds.length >= 5} data-testid="button-upload-listing-photos">
      Click here to upload photos
    </button>
    <section className="listing-photo-review" aria-label="Review uploaded photos">
      <div className="listing-photo-review-heading"><strong>Review your photos</strong><span aria-live="polite">{photoIds.length} of 5 uploaded</span></div>
      {activePreviewUrl
        ? <img className="listing-photo-preview-large" src={activePreviewUrl} alt={`Large preview of item photo ${activePreviewIndex + 1}`} />
        : <div className="listing-photo-review-empty">Your uploaded photos will appear here. Start with a clear, well-lit photo of the full item.</div>}
      {photoIds.length > 0 && <div className="listing-photo-thumbnails" aria-label="Choose a photo to preview">{photoIds.map((id, i) => <div key={id}>
        <button type="button" className="listing-photo-review-thumb" onClick={() => setActivePreviewId(id)} aria-label={`Preview photo ${i + 1}`} aria-pressed={activePreviewId === id}>
          <img src={previews[id] ?? photoSrc(`/api/collectors/listing-photos/${id}`)} alt="" />
        </button>
        <button type="button" className="small-action" onClick={() => onChange({ photoSource: 'upload', photoIds: photoIds.filter(value => value !== id) })} aria-label={`Remove photo ${i + 1}`}>Remove</button>
      </div>)}</div>}
    </section>
    {busy && <p role="status">Uploading photos…</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </fieldset>;
}
