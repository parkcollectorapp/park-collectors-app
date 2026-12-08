import { useMemo, useState } from 'react';
import { Link } from 'wouter';
import { ArrowRight, Check, LockKeyhole, Sparkles } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import {
  useGetMyReferenceCollection, useSetReferenceCollectionItem, useGetMemberReferenceCollection,
  useGetReferenceCatalogAdditions,
  getGetMyReferenceCollectionQueryKey, getGetMemberReferenceCollectionQueryKey,
} from '@workspace/api-client-react';
import { referenceCatalogWithAdditions, type ReferenceCatalogItem } from '@/lib/referenceCatalog';
import { ItemPhoto } from './CatalogChooser';
import { PinBoard } from './PinBoard';
import { CatalogPhotoFinder } from './CatalogPhotoFinder';
import './reference-collections.css';

export const collectionSections = [
  { key: 'buckets', label: 'Buckets', title: 'Buckets', href: '/collection' },
  { key: 'pins', label: 'Pin Board', title: 'Pin Board', href: '/collection/pins' },
  { key: 'loungefly', label: 'Loungefly', title: 'Loungefly collection', href: '/collection/loungefly' },
  { key: 'ears', label: 'Ears', title: 'Ears collection', href: '/collection/ears' },
  { key: 'medallions', label: 'Medallions', title: 'Medallions collection', href: '/collection/medallions' },
  { key: 'sippers', label: 'Sippers', title: 'Sippers collection', href: '/collection/sippers' },
  { key: 'ice-cream-buckets', label: 'Ice Cream Buckets', title: 'Ice Cream Buckets collection', href: '/collection/ice-cream-buckets' },
] as const;
export const referenceSections = collectionSections.filter(s => s.key !== 'buckets');
export const sectionFor = (key: string) => referenceSections.find(s => s.key === key);

export function CollectionNav({ active }: { active: string }) {
  const photoCategory = collectionSections.find(section => section.key === active)?.key;
  return <nav className="rc-nav" aria-label="My collections">
    {collectionSections.map(s => <Link key={s.key} href={s.href} aria-current={active === s.key ? 'page' : undefined}
      className={`rc-tab ${active === s.key ? 'active' : ''}`} data-testid={`link-collection-${s.key}`}>{s.label}</Link>)}
    {photoCategory && <CatalogPhotoFinder category={photoCategory} />}
  </nav>;
}

function errorText(error: unknown) {
  const e = error as { status?: number; message?: string } | null;
  return e?.message ? `Could not save: ${e.message}` : 'Could not save this change. Please try again.';
}

/** Add/remove toggle for one reference item, with pending + error states. */
export function useReferenceToggle(memberId?: string) {
  const qc = useQueryClient();
  const mutation = useSetReferenceCollectionItem();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (itemId: string, owned: boolean) => {
    if (pendingId) return;
    setPendingId(itemId);
    setErrors(e => ({ ...e, [itemId]: '' }));
    mutation.mutate({ itemId, data: { owned } }, {
      onSuccess: () => {
        void qc.invalidateQueries({ queryKey: getGetMyReferenceCollectionQueryKey() });
        if (memberId) void qc.invalidateQueries({ queryKey: getGetMemberReferenceCollectionQueryKey(memberId) });
        void qc.invalidateQueries({ predicate: query =>
          typeof query.queryKey[0] === 'string' && query.queryKey[0].includes('/members/') &&
          query.queryKey[0].endsWith('/reference-collection') });
      },
      onError: err => setErrors(e => ({ ...e, [itemId]: errorText(err) })),
      onSettled: () => setPendingId(null),
    });
  };
  return { set, pendingId, errors };
}

function itemsFrom(entries: { itemId: string; category: string; owned: boolean }[] | undefined, category: string, additions?: Parameters<typeof referenceCatalogWithAdditions>[0]) {
  const byId = new Map(referenceCatalogWithAdditions(additions).map(item => [item.id, item]));
  return (entries || []).filter(e => e.owned && e.category === category)
    .map(e => byId.get(e.itemId)).filter((i): i is ReferenceCatalogItem => Boolean(i));
}

export function MiniCard({ item, children }: { item: ReferenceCatalogItem; children?: React.ReactNode }) {
  return <article className="rc-card surface" data-testid={`card-collection-${item.id}`}>
    <Link href={`/catalog/${item.category}/${item.id}`} className="ref-photo-link" aria-label={`View details for ${item.name}`}><ItemPhoto item={item} /></Link>
    <div className="rc-card-body">
      <span className="ref-year">{item.year}{item.resorts.length ? ` · ${item.resorts.join(', ')}` : ''}</span>
      <Link href={`/catalog/${item.category}/${item.id}`} className="rc-card-title story" data-testid={`link-collection-item-${item.id}`}>{item.name}</Link>
      {children}
    </div>
  </article>;
}

function Skeletons() { return <div className="rc-grid" aria-label="Loading">{[0, 1, 2].map(i => <div key={i} className="skeleton rc-skel" />)}</div>; }

export function ReferenceCollectionPage({ category }: { category: string }) {
  const section = sectionFor(category);
  const { data, isLoading, isError, refetch } = useGetMyReferenceCollection();
  const additions = useGetReferenceCatalogAdditions();
  const toggle = useReferenceToggle();
  const items = useMemo(() => itemsFrom(data, category, additions.data), [data, category, additions.data]);
  if (!section) return <section className="catalog-empty-page surface"><div className="eyebrow">MY COLLECTIONS</div><h1 className="story">Collection not found</h1><CollectionNav active="" /></section>;
  return <section className="rc-page" data-testid={`page-collection-${category}`}>
    <div className="title-block reveal"><div><div className="eyebrow">YOUR PRIVATE CABINET</div><h1 className="story">{section.title}</h1><p className="intro-copy">Pieces from the {section.label.toLowerCase()} catalog you have marked as yours.</p></div>
      <div className="title-action"><Link href={`/catalog/${category}`} className="button-quiet" data-testid="link-browse-catalog">Browse catalog <ArrowRight size={15} /></Link></div></div>
    <CollectionNav active={category} />
    {isLoading ? <Skeletons /> : isError ? <div className="empty-panel"><h3 className="story">We hit a small snag</h3><p>Your {section.label.toLowerCase()} could not be loaded.</p><button type="button" className="button-quiet" onClick={() => void refetch()} data-testid="button-retry-collection">Try again</button></div>
      : items.length ? <>
        <p className="rc-count" data-testid="text-collection-count">{items.length} {items.length === 1 ? 'piece' : 'pieces'} collected</p>
        {category === 'pins' ? <PinBoard items={items} title="My Pin Board" /> : <div className="rc-grid">{items.map(item => <MiniCard key={item.id} item={item}>
          <button type="button" className="icon-action selected" disabled={toggle.pendingId !== null} onClick={() => toggle.set(item.id, false)} data-testid={`button-remove-${item.id}`}>
            <Check size={15} /> {toggle.pendingId === item.id ? 'Removing…' : 'Remove'}</button>
          {toggle.errors[item.id] && <p className="form-error" role="alert">{toggle.errors[item.id]}</p>}
        </MiniCard>)}</div>}
      </> : <div className="empty-panel"><div className="empty-icon"><Sparkles size={24} /></div><h3 className="story">Nothing here yet</h3><p>Open any {section.label.toLowerCase()} entry in the catalog and add it to your collection.</p><Link href={`/catalog/${category}`} className="button-gold" data-testid="link-empty-catalog">Explore {section.label.toLowerCase()} <ArrowRight size={15} /></Link></div>}
  </section>;
}

export function MemberReferenceCollection({ memberId }: { memberId: string }) {
  const [active, setActive] = useState<string>('pins');
  const additions = useGetReferenceCatalogAdditions();
  const { data, isLoading, isError, error, refetch } = useGetMemberReferenceCollection(memberId, { query: { enabled: !!memberId, queryKey: getGetMemberReferenceCollectionQueryKey(memberId), retry: false, staleTime: 0, refetchOnMount: 'always', refetchInterval: 30_000 } });
  const items = useMemo(() => itemsFrom(data, active, additions.data), [data, active, additions.data]);
  const forbidden = (error as { status?: number } | null)?.status === 403;
  return <section className="rc-member surface" aria-label="Other collections" data-testid="section-member-reference">
    <div className="eyebrow">MORE COLLECTIONS</div>
    <div className="rc-nav" role="tablist">{referenceSections.map(s => {
      const n = itemsFrom(data, s.key, additions.data).length;
      return <button key={s.key} type="button" role="tab" aria-selected={active === s.key} className={`rc-tab ${active === s.key ? 'active' : ''}`} onClick={() => setActive(s.key)} data-testid={`tab-member-${s.key}`}>{s.label}{data ? <span className="rc-tab-count">{n}</span> : null}</button>;
    })}</div>
    {isLoading ? <Skeletons /> : forbidden ? <p className="rc-private"><LockKeyhole size={15} /> This collection is private.</p>
      : isError ? <div className="rc-private"><span>Collections could not be loaded.</span> <button type="button" className="text-button" onClick={() => void refetch()}>Try again</button></div>
      : items.length ? active === 'pins' ? <PinBoard items={items} /> : <div className="rc-grid">{items.map(item => <MiniCard key={item.id} item={item} />)}</div>
      : <p className="rc-private">No pieces in this collection yet.</p>}
  </section>;
}
