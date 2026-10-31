import { useMemo } from 'react';
import { Link } from 'wouter';
import { ArrowLeft, Check, ExternalLink, Plus } from 'lucide-react';
import { useGetMyReferenceCollection } from '@workspace/api-client-react';
import { referenceItemById } from '@/lib/referenceCatalog';
import { ItemPhoto, formatCatalogDate, referenceCatalogs } from './CatalogChooser';
import { sectionFor, useReferenceToggle } from './ReferenceCollections';
import './reference-collections.css';

export function ReferenceItemDetail({ category, itemId }: { category: string; itemId: string }) {
  const item = referenceItemById.get(itemId);
  const catalog = referenceCatalogs[category as keyof typeof referenceCatalogs];
  const { data, isLoading, isError, refetch } = useGetMyReferenceCollection();
  const toggle = useReferenceToggle();
  const owned = useMemo(() => Boolean(data?.some(e => e.itemId === itemId && e.owned)), [data, itemId]);

  if (!item || !catalog || item.category !== category) {
    return <section className="catalog-empty-page surface" data-testid="page-reference-not-found">
      <div className="eyebrow">REFERENCE CATALOG</div><h1 className="story">Item not found</h1>
      <p>This catalog entry does not exist in that catalog.</p>
      <Link href={catalog ? `/catalog/${category}` : '/catalog'} className="button-quiet"><ArrowLeft size={16} /> Back to catalog</Link>
    </section>;
  }
  const section = sectionFor(category)!;
  const pending = toggle.pendingId === item.id;
  return <section className="rc-detail" data-testid={`page-reference-${item.id}`}>
    <div className="rc-backs">
      <Link href={`/catalog/${category}`} className="back-link" data-testid="link-back-catalog"><ArrowLeft size={16} /> {catalog.label} catalog</Link>
      <Link href={section.href} className="back-link" data-testid="link-back-collection">My {section.label}</Link>
    </div>
    <div className="rc-detail-layout">
      <div className="rc-detail-photo surface"><ItemPhoto item={item} />{item.imageCredit && <p className="ref-credit">Photo: {item.imageCredit}</p>}</div>
      <div className="rc-detail-copy surface reveal">
        <div className="eyebrow">{catalog.label.toUpperCase()} · {item.year}</div>
        <h1 className="story" data-testid="text-reference-name">{item.name}</h1>
        {item.resorts.length > 0 && <p className="ref-year">{item.resorts.join(', ')}</p>}
        {item.location && <p className="ref-location">{item.location}</p>}
        <dl className="ref-facts">
          <div><dt>Availability</dt><dd data-testid="text-detail-availability">{item.releaseDate ? `Released ${formatCatalogDate(item.releaseDate)}` : `Reported available ${formatCatalogDate(item.reportedOn)}`}</dd></div>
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
        <div className="gold-line" />
        <div className="ref-source">
          <span className="eyebrow">SOURCES</span>
          <a href={item.sourceUrl} target="_blank" rel="noreferrer" className="text-link" data-testid="link-detail-source">{item.sourceTitle || 'View source'} <ExternalLink size={12} aria-hidden="true" /><span className="sr-only"> (opens in a new tab)</span></a>
          {item.additionalSources?.map(s => <a key={s.url} href={s.url} target="_blank" rel="noreferrer" className="text-link">{s.title} · {formatCatalogDate(s.reportedOn)} <ExternalLink size={12} aria-hidden="true" /></a>)}
        </div>
      </div>
    </div>
  </section>;
}
