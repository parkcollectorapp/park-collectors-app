import { CatalogBuyNow } from './CatalogBuyNow';
import { RequestReleaseButton } from './ReleaseRequests';
import { useMemo } from 'react';
import { Link } from 'wouter';
import { ArrowLeft, Check, ExternalLink, Heart, Plus } from 'lucide-react';
import { useGetMyReferenceCollection, useGetMyReferenceWishlist, useGetReferenceCatalogAdditions, getGetMyReferenceWishlistQueryKey } from '@workspace/api-client-react';
import { findReferenceCatalogItem } from '@/lib/referenceCatalog';
import { formatCatalogDate, referenceCatalogs } from './CatalogChooser';
import { ReferenceItemPhotos } from './ReferenceItemPhotos';
import { sectionFor, useReferenceToggle } from './ReferenceCollections';
import { useReferenceWishToggle } from './ReferenceWishlist';
import './reference-collections.css';
import { CatalogMarketplaceEntry } from './BucketMarketplaceEntry';
import { referenceSalePath } from '@/lib/catalogSale';
import { isReferenceNewRelease } from '@workspace/api-zod/reference-catalog';
import { ReferenceReleaseReport } from './ReferenceReleaseReport';

export function ReferenceItemDetail({ category, itemId }: { category: string; itemId: string }) {
  const additions = useGetReferenceCatalogAdditions();
  const item = findReferenceCatalogItem(itemId, additions.data);
  const catalog = referenceCatalogs[category as keyof typeof referenceCatalogs];
  const { data, isLoading, isError, refetch } = useGetMyReferenceCollection();
  const toggle = useReferenceToggle();
  const wishlist = useGetMyReferenceWishlist({ query: { queryKey: getGetMyReferenceWishlistQueryKey() } });
  const wishToggle = useReferenceWishToggle();
  const wished = Boolean(wishlist.data?.some(e => e.itemId === itemId && e.wishlisted));
  const owned = useMemo(() => Boolean(data?.some(e => e.itemId === itemId && e.owned)), [data, itemId]);

  if (!item && additions.isLoading) return <section className="catalog-empty-page surface" role="status">Loading catalog item…</section>;
  if (!item || !catalog || item.category !== category) {
    return <section className="catalog-empty-page surface" data-testid="page-reference-not-found">
      <div className="eyebrow">REFERENCE CATALOG</div><h1 className="story">Item not found</h1>
      <p>This catalog entry does not exist in that catalog.</p>
      <Link href={catalog ? `/catalog/${category}` : '/catalog'} className="button-quiet"><ArrowLeft size={16} /> Back to catalog</Link>
    </section>;
  }
  const section = sectionFor(category)!;
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit',
  }).format(new Date());
  const newRelease = isReferenceNewRelease(item, `${today}-01`);
  const pending = toggle.pendingId === item.id;
  return <section className="rc-detail" data-testid={`page-reference-${item.id}`}>
    <div className="rc-backs">
      <Link href={`/catalog/${category}`} className="back-link" data-testid="link-back-catalog"><ArrowLeft size={16} /> {catalog.label} catalog</Link>
      <Link href={section.href} className="back-link" data-testid="link-back-collection">My {section.label}</Link>
    </div>
    <div className="rc-detail-layout">
      <ReferenceItemPhotos item={item} />
      <div className="rc-detail-copy surface reveal">
        <div className="eyebrow">{catalog.label.toUpperCase()}{item.year ? ` · ${item.year}` : ''}</div>
        <h1 className="story" data-testid="text-reference-name">{item.name}</h1>
        {item.resorts.length > 0 && <p className="ref-year">{item.resorts.join(', ')}</p>}
        {item.location && <p className="ref-location">{item.location}</p>}
        <dl className="ref-facts">
          <div><dt>Availability</dt><dd data-testid="text-detail-availability">{item.releaseDate ? `${item.releaseStatus === 'announced' ? 'Expected release' : 'Released'} ${formatCatalogDate(item.releaseDate)}` : item.releaseStatus === 'announced' ? `Announced ${formatCatalogDate(item.reportedOn)} · Release date TBA` : `${item.availability && item.availability !== 'Available' ? 'Source date reported' : item.listingEvidence ? 'Listed by source' : 'Reported available'} ${formatCatalogDate(item.reportedOn)}`}</dd></div>
          {item.availability && <div><dt>Source status</dt><dd data-testid="text-detail-source-status">{item.availability}</dd></div>}
          <div><dt>Reported price</dt><dd data-testid="text-detail-price">{item.price ?? 'Not supplied by source'}</dd></div>
        </dl>
        {item.notes && <p className="ref-notes">{item.notes}</p>}
        <div className="rc-own">
          {isLoading ? <div className="skeleton rc-btn-skel" aria-label="Loading your collection" /> : isError
            ? <p className="form-error" role="alert">Your collection could not be loaded. <button type="button" className="text-button" onClick={() => void refetch()}>Try again</button></p>
            : <button type="button" className={owned ? 'button-quiet' : 'button-gold'} disabled={pending} onClick={() => toggle.set(item.id, !owned)} data-testid="button-toggle-reference">
              {owned ? <Check size={16} /> : <Plus size={16} />}{pending ? 'Saving…' : owned ? `In my ${section.label} · Remove` : `Add to my ${section.label}`}</button>}
          {toggle.errors[item.id] && <p className="form-error" role="alert" data-testid="text-toggle-error">{toggle.errors[item.id]}</p>}
        </div>
        <CatalogMarketplaceEntry path={referenceSalePath(item.id)} />
        <div className="rc-own">
          {wishlist.isLoading ? <p role="status">Loading your wish list…</p> : wishlist.isError
            ? <p className="form-error" role="alert">Your wish list could not be loaded. <button type="button" className="text-button" onClick={() => void wishlist.refetch()}>Try again</button></p>
            : <button type="button" className="button-quiet" disabled={Boolean(wishToggle.pendingId)} onClick={() => wishToggle.set(item.id, !wished)} data-testid="button-toggle-reference-wishlist">
              <Heart size={16} fill={wished ? 'currentColor' : 'none'} />{wishToggle.pendingId ? 'Saving…' : wished ? 'On my wish list · Remove' : 'Add to my wish list'}</button>}
          {wishToggle.error && <p className="form-error" role="alert">{wishToggle.error}</p>}
          <Link href={`/wishlist/${category}`} className="text-link">View my {category === 'pins' ? 'pin' : catalog.label.toLowerCase()} wish list</Link>
        </div>
        {!newRelease && <CatalogBuyNow category={item.category} itemId={item.id} name={item.name}/>}
        <RequestReleaseButton category={item.category} itemId={item.id} name={item.name} releaseDate={item.releaseDate} buyNow={newRelease}/>
        <div className="gold-line" />
        <div className="ref-source">
          <span className="eyebrow">SOURCES</span>
          {item.sourceUrl ? <a href={item.sourceUrl} target="_blank" rel="noreferrer" className="text-link" data-testid="link-detail-source">{item.sourceTitle || 'View source'} <ExternalLink size={12} aria-hidden="true" /><span className="sr-only"> (opens in a new tab)</span></a> : <span>{item.sourceTitle || 'Source link not supplied'}</span>}
          {item.additionalSources?.map(s => <a key={s.url} href={s.url} target="_blank" rel="noreferrer" className="text-link">{s.title} · {formatCatalogDate(s.reportedOn)} <ExternalLink size={12} aria-hidden="true" /></a>)}
        </div>
        <ReferenceReleaseReport category={item.category} itemId={item.id} />
      </div>
    </div>
  </section>;
}
