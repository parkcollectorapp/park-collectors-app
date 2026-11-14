import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useCancelAdminMarketplaceOffer, useGetAdminMarketplaceOffers, getGetAdminMarketplaceOffersQueryKey, getGetMarketplaceOffersQueryKey } from '@workspace/api-client-react';
import type { AdminMarketplaceOffer } from '@workspace/api-client-react';
import { apiFailure } from '@/components/CollectorProfileGate';
import './owner-marketplace-offers.css';

const money = (cents: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100);

export function OwnerMarketplaceOffers() {
  const qc = useQueryClient();
  const query = useGetAdminMarketplaceOffers({ query: { queryKey: getGetAdminMarketplaceOffersQueryKey(), refetchInterval: 30_000 } });
  const cancel = useCancelAdminMarketplaceOffer();
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const remove = (offer: AdminMarketplaceOffer) => {
    if (!window.confirm(`Cancel the accepted ${money(offer.amountCents)} offer for ${offer.title}? The listing will stay active at ${money(Math.round(offer.askingPrice * 100))}.`)) return;
    setNotice('');
    setError('');
    cancel.mutate({ id: offer.id, data: { version: offer.version } }, {
      onSuccess: result => {
        setNotice(result.listingRemainsActive
          ? `${offer.title}: accepted offer canceled. The marketplace listing remains active at its asking price.`
          : `${offer.title}: accepted offer canceled. The listing is not currently active.`);
        void qc.invalidateQueries({ queryKey: getGetAdminMarketplaceOffersQueryKey() });
        void qc.invalidateQueries({ queryKey: getGetMarketplaceOffersQueryKey() });
      },
      onError: err => setError(apiFailure(err).data?.error || 'The offer could not be canceled. Refresh and try again.'),
    });
  };

  return <section className="owner-marketplace-offers surface" aria-labelledby="owner-marketplace-offers-title" data-testid="owner-marketplace-offers">
    <div className="owner-marketplace-offers-head">
      <div><span className="eyebrow">MARKETPLACE MANAGEMENT</span><h2 className="story" id="owner-marketplace-offers-title">Accepted offers</h2>
        <p className="intro-copy">Cancel an accepted test offer without removing its listing or changing the asking price.</p></div>
      <span className="offers-count">{query.data?.length ?? 0} accepted</span>
    </div>
    {notice && <p className="owner-offer-notice" role="status" data-testid="owner-offer-notice">{notice}</p>}
    {error && <p className="form-error" role="alert" data-testid="owner-offer-error">{error}</p>}
    {query.isLoading ? <div className="offers-skeleton" aria-label="Loading accepted offers"><div className="skeleton" /></div>
      : query.isError ? <div className="offers-empty" role="alert">Accepted offers could not be loaded. <button type="button" className="button-quiet" onClick={() => void query.refetch()}>Try again</button></div>
      : !query.data?.length ? <div className="offers-empty" data-testid="owner-offers-empty">No accepted offers to review.</div>
      : <div className="owner-offer-list">{query.data.map(offer => <article className="owner-offer-row" key={offer.id} data-testid={`owner-offer-${offer.id}`}>
        <div><strong>{offer.title}</strong><span>{offer.buyerName} offered {money(offer.amountCents)} · asking {money(Math.round(offer.askingPrice * 100))}</span><small>Seller: {offer.sellerName}{!offer.available ? ' · listing not currently available' : ''}</small></div>
        <button type="button" className="small-action danger-action" disabled={cancel.isPending}
          onClick={() => remove(offer)} data-testid={`button-cancel-owner-offer-${offer.id}`}>
          {cancel.isPending && cancel.variables?.id === offer.id ? 'Canceling…' : 'Cancel accepted offer'}
        </button>
      </article>)}</div>}
  </section>;
}
