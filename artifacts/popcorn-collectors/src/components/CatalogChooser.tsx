import { ArrowLeft, ArrowRight, Sparkles } from 'lucide-react';
import { Link } from 'wouter';
import './catalog-chooser.css';

export const referenceCatalogs = {
  pins: { label: 'Pins', mark: 'P' },
  loungefly: { label: 'Loungefly', mark: 'L' },
  ears: { label: 'Ears', mark: 'E' },
  medallions: { label: 'Medallions', mark: 'M' },
} as const;

const choices = [
  {
    key: 'buckets',
    label: 'Buckets',
    mark: 'B',
    detail: 'Browse the popcorn bucket catalog, with release history and collector details.',
    href: '/catalog/buckets',
  },
  ...Object.entries(referenceCatalogs).map(([key, item]) => ({
    key,
    ...item,
    detail: `Browse the ${item.label.toLowerCase()} reference catalog.`,
    href: `/catalog/${key}`,
  })),
];

export function CatalogChooser() {
  return (
    <section className="catalog-chooser reveal" aria-labelledby="catalog-chooser-title">
      <div className="catalog-chooser-heading">
        <div className="eyebrow"><Sparkles size={14} aria-hidden="true" /> THE COLLECTOR CABINET</div>
        <h1 className="story" id="catalog-chooser-title">Choose a catalog</h1>
        <p>Select the kind of park-day collectible you want to explore.</p>
      </div>
      <div className="catalog-choice-grid">
        {choices.map(choice => (
          <Link
            key={choice.key}
            href={choice.href}
            className="catalog-choice-card surface"
            data-testid={`link-catalog-${choice.key}`}
          >
            <span className="catalog-choice-mark" aria-hidden="true">{choice.mark}</span>
            <span className="catalog-choice-copy">
              <strong className="story">{choice.label}</strong>
              <small>{choice.detail}</small>
            </span>
            <ArrowRight className="catalog-choice-arrow" size={18} aria-hidden="true" />
          </Link>
        ))}
      </div>
    </section>
  );
}

export function CatalogCategoryPage({ category }: { category: string }) {
  const catalog = referenceCatalogs[category as keyof typeof referenceCatalogs];
  if (!catalog) {
    return (
      <section className="catalog-empty-page surface">
        <div className="eyebrow">REFERENCE CATALOG</div>
        <h1 className="story">Catalog not found</h1>
        <p>Choose one of the available catalogs to continue.</p>
        <Link href="/catalog" className="button-quiet"><ArrowLeft size={16} /> Choose a catalog</Link>
      </section>
    );
  }

  return (
    <section className="catalog-empty-page surface" data-testid={`page-catalog-${category}`}>
      <Link href="/catalog" className="back-link"><ArrowLeft size={16} /> All catalogs</Link>
      <div className="catalog-empty-mark" aria-hidden="true">{catalog.mark}</div>
      <div className="eyebrow">REFERENCE CATALOG</div>
      <h1 className="story">{catalog.label}</h1>
      <p>No verified {catalog.label.toLowerCase()} catalog entries have been added yet. Items will appear here when catalog records are available.</p>
      <p className="catalog-empty-note">No sample products are being shown.</p>
    </section>
  );
}
