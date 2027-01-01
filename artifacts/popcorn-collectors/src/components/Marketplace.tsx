import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Landmark, LoaderCircle, PackageCheck, RefreshCw, ShieldCheck, Truck } from 'lucide-react';
import {
  useGetSellerPayouts, useOnboardSeller, useGetMarketplaceOrders, useActOnMarketplaceOrder,
  getGetSellerPayoutsQueryKey, getGetMarketplaceOrdersQueryKey, getGetListingsQueryKey,
  getGetBucketsQueryKey, getGetCollectorSummaryQueryKey, getGetMembersQueryKey,
  getGetMemberQueryKey, getGetCollectorRankingsQueryKey, getGetAdminStatsQueryKey,
} from '@workspace/api-client-react';
import type { Listing, MarketplaceOrder } from '@workspace/api-client-react';
import { apiFailure } from '@/components/CollectorProfileGate';
import { availableActions, FINANCIAL_ACTIONS, centsLabel, quote, stateLabels, type OrderActionName } from '@/lib/marketplaceMoney';
import './marketplace.css';
import { orderItemLine } from '@/lib/marketplaceBundle';
import { ShippingLabelPanel } from './ShippingLabelPanel';
import { OrderTracking } from './OrderTracking';
import { OrderTrackingEditor } from './OrderTrackingEditor';
import { OrderFolders } from './OrderFolders';
import { CancellationBalance } from './CancellationBalance';
import { cancellationStatus, cancellationStatusCopy, deadlineInfo, formatTimeLeft, payoutNote, sellerMoneyLines, shipmentBlocked } from '@/lib/shippingPolicy';
import { BuyerSellerReview } from './SellerReviews';
import { MakeOfferButton } from './MarketplaceOffers';
import { DeliveryDecision, DeliveryIssueNotice, ResolveIssueForm, issueOpen, type IssueExtra } from './DeliveryDecision';
import { OrderReassignment } from './OrderReassignment';
import { RestoreOrderDeadline } from './RestoreOrderDeadline';
import { SellerShippingProfileForm } from './SellerShippingProfileForm';

const errText = (e: unknown, fallback: string) => apiFailure(e).data?.error ?? fallback;
const MarketplaceCheckout = lazy(() => import('./MarketplaceCheckout').then(module => ({ default: module.MarketplaceCheckout })));

export const FEE_COPY = 'Sellers pay $1.00 per single Pin or Medallion; $5.00 per Pin set, set of 4 Medallions, Popcorn Bucket, Loungefly, Sipper, or Ears. Processing of 2.99% + $0.30 per sale is also deducted from item price plus shipping collected.';
export const FUNDS_COPY = 'Payments stay in the platform Stripe balance until the buyer accepts delivery, or 24 hours after delivery is recorded in the app if no delivery issue was reported. This is not a legal escrow service. All sale payments happen only through platform Stripe checkout; never pay or accept payment directly.';

export function PayoutCard() {
  const { data, isLoading, isError, refetch } = useGetSellerPayouts({ query: { queryKey: getGetSellerPayoutsQueryKey(), refetchOnMount: 'always' } });
  const onboard = useOnboardSeller();
  const [error, setError] = useState('');
  const refreshStarted = useRef(false);
  useEffect(() => {
    const url = new URL(window.location.href);
    const payoutReturn = url.searchParams.get('payouts');
    if (payoutReturn === 'return') void refetch();
    if (payoutReturn === 'refresh' && !refreshStarted.current) {
      refreshStarted.current = true;
      url.searchParams.delete('payouts');
      window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
      onboard.mutate(undefined, {
        onSuccess: result => window.location.assign(result.url),
        onError: e => setError(errText(e, 'Could not renew Stripe onboarding. Please try again.')),
      });
    }
  }, [refetch, onboard.mutate]);
  const start = () => { setError(''); onboard.mutate(undefined, { onSuccess: r => { window.location.assign(r.url); }, onError: e => setError(errText(e, 'Could not open Stripe onboarding. Please try again.')) }); };
  return <section className="payout-card surface" data-testid="card-payouts">
    <div className="payout-head"><Landmark size={20} /><div><div className="eyebrow">SELLER PAYOUTS</div><h2 className="story">Stripe payout account</h2></div></div>
    {isLoading ? <p role="status">Checking your payout account…</p> : isError || !data ? <div><p className="form-error">Payout status could not be loaded.</p><button className="button-quiet" onClick={() => void refetch()}>Try again</button></div> : <>
      <p data-testid="status-payouts"><strong>{data.ready ? 'Ready for payouts' : data.connected ? 'Setup incomplete' : 'Not connected'}</strong> · {data.message}</p>
      {!data.checkoutAvailable && <p className="market-warning"><AlertTriangle size={15} /> Marketplace checkout is not available right now. Buyers cannot pay until it is configured.</p>}
      {!data.ready && <p className="market-warning"><AlertTriangle size={15} /> Until your payout account is ready, buyers cannot check out your sale listings.</p>}
      {!data.shippingProfileReady && <p className="market-warning"><AlertTriangle size={15} /> Save a private return address and package details before buyers can check out your shipping listings.</p>}
      <button className="button-gold" onClick={start} disabled={onboard.isPending} data-testid="button-onboard">{onboard.isPending ? 'Opening Stripe…' : data.connected ? (data.ready ? 'Manage payout account' : 'Finish payout setup') : 'Connect payout account'}</button>
      {error && <p className="form-error" role="alert">{error}</p>}
    </>}
    <SellerShippingProfileForm />
  </section>;
}

export function PayoutArea() {
  return <><PayoutCard /><CancellationBalance /></>;
}

export function ListingMoney({ item, isOwn, signedIn = true, guestCheckout = false, marketplaceListings, compact = false, showShippingOrigin = false }: { item: Listing; isOwn: boolean; signedIn?: boolean; guestCheckout?: boolean; marketplaceListings?: Listing[]; compact?: boolean; showShippingOrigin?: boolean }) {
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  if (item.type === 'trade') return <div className={`listing-money ${compact ? 'listing-money-compact' : ''}`}>
    <strong>Trade only</strong>
    {(compact || showShippingOrigin) && <span className="listing-ship-origin" data-testid={`text-ship-from-${item.id}`}>Ships from ZIP {item.sellerZip || 'not provided'}</span>}
  </div>;
  const q = quote(item.price, 15, item);
  const status = item.status ?? 'listed';
  const approved = item.reviewStatus === 'approved';
  return <div className={`listing-money ${compact ? 'listing-money-compact' : ''}`} data-testid={`money-listing-${item.id}`}>
    {compact
      ? <strong className="listing-compact-price">{centsLabel(q.itemCents)}</strong>
      : <>
        <div className="money-row"><span>{(item.quantityAvailable ?? 1) > 1 ? 'Unit price (each)' : 'Item'}</span><span>{centsLabel(q.itemCents)}</span></div>
        {(item.quantityAvailable ?? 1) > 1 && <span data-testid={`text-stock-${item.id}`}>{item.quantityAvailable} available</span>}
        {item.bundleEligible === false && <span className="order-meta" data-testid={`text-not-bundle-${item.id}`}>Not eligible for bundling</span>}
        {item.saleUnit === 'set' && <span>Set of {item.itemCount} {item.productCategory === 'pin' ? 'Pins' : 'Medallions'}</span>}
        <div className="money-row"><span>Shipping</span><span>Calculated at checkout</span></div>
        {item.fulfillmentType === 'printify' && <span className="order-meta" data-testid={`text-printify-${item.id}`}>Sizes {(item.sizes ?? []).join('–') || 'S–2XL'} · printed to order · ships from Printify</span>}
        {isOwn && !item.sellerZip && item.fulfillmentType !== 'printify' && <span className="market-warning">Edit this listing to add your private ship-from ZIP before buyers can check out.</span>}
        {status !== 'listed' && <span className="order-pill">{status === 'reserved' ? 'Checkout in progress' : 'Sold'}</span>}
        {status === 'listed' && !approved && <span className={`order-pill review-pill review-${item.reviewStatus ?? 'pending'}`} data-testid={`status-listing-approval-${item.id}`}>{item.reviewStatus === 'rejected' ? 'Changes needed' : 'Awaiting owner approval'}</span>}
      </>}
    {compact && <span className="listing-ship-origin" data-testid={`text-ship-from-${item.id}`}>Ships from ZIP {item.sellerZip || 'not provided'}</span>}
    {!compact && showShippingOrigin && <div className="money-row" data-testid={`text-ship-from-${item.id}`}><span>Ships from ZIP</span><span>{item.sellerZip || 'not provided'}</span></div>}
    {!isOwn && (signedIn || guestCheckout) && status === 'listed' && approved && (item.quantityAvailable ?? 1) > 0 && <button className="button-gold buy-button" onClick={() => setCheckoutOpen(true)} data-testid={`button-buy-${item.id}`}>Calculate shipping &amp; buy</button>}
    <MakeOfferButton item={item} isOwn={isOwn} signedIn={signedIn} />
    {checkoutOpen && <Suspense fallback={<p role="status">Preparing secure checkout…</p>}><MarketplaceCheckout listing={item} close={() => setCheckoutOpen(false)} guest={guestCheckout} marketplaceListings={marketplaceListings} /></Suspense>}
  </div>;
}

function Address({ details }: { details: MarketplaceOrder['shippingDetails'] }) {
  if (!details) return <span>Not provided yet</span>;
  const d = details as { name?: string; address?: Record<string, string | null> };
  const a = d.address ?? {};
  return <span>{[d.name, a.line1, a.line2, [a.city, a.state, a.postal_code].filter(Boolean).join(' '), a.country].filter(Boolean).join(', ')}</span>;
}

const actionLabel: Record<OrderActionName, string> = {
  verify: 'Recheck payment', ship: 'Mark shipped', receive: 'Item received', confirm_delivery: 'Confirm delivery',
  release: 'Release funds to seller', refund: 'Refund buyer', cancel: 'Cancel order',
  report_issue: 'Escalate to admin and hold funds', resolve_issue: 'Mark issue resolved',
  restore_deadline: 'Keep order active · extend 10 days',
  archive_external: 'Archive completed order', restore_external_archive: 'Restore to current orders',
};
const confirmCopy: Partial<Record<OrderActionName, string>> = {
  receive: 'Confirm you received this item and it is satisfactory. This releases the funds to the seller and cannot be undone.',
  report_issue: 'Send this problem to the admin? The seller payout stays on hold until the admin resolves it.',
  confirm_delivery: 'Confirm you checked the carrier tracking and it shows delivered. If the buyer does not accept or report a problem, funds are automatically released 24 hours after delivery is recorded in the app.',
  release: 'Release the seller payout now? This transfers funds from the platform Stripe balance.',
  refund: 'Refund the buyer in full? Refunds may take several days and can show as pending.',
  cancel: 'Cancel this unpaid checkout? Any open Stripe checkout session will be expired and the held inventory returned.',
  restore_deadline: 'Keep this paid order active and give the current seller ten more days to ship? The app will verify Stripe has no pending or completed refund first. The payment, seller assignment, and buyer-confirmed payout hold will remain unchanged.',
  archive_external: 'Move this paid order to Past orders based on your confirmation that it was delivered and paid outside the app? This records an owner archive only. It will not change delivery or Stripe payout fields and will not move money.',
  restore_external_archive: 'Remove the manual archive record? The order will return to Current orders unless its delivery and Stripe payout are already recorded.',
};

/** Seller/admin-only worker refund error; tolerant of clients generated before the field existed. */
export const refundErrorOf = (order: MarketplaceOrder) => (order as MarketplaceOrder & { cancellationError?: string | null }).cancellationError?.trim() || null;

export function OrderCard({ order, meId, isOwner }: { order: MarketplaceOrder; meId?: string; isOwner: boolean }) {
  const qc = useQueryClient();
  const act = useActOnMarketplaceOrder();
  const [error, setError] = useState('');
  const [shipOpen, setShipOpen] = useState(false);
  const [carrier, setCarrier] = useState('');
  const [tracking, setTracking] = useState('');
  const blocked = shipmentBlocked(order);
  const deadline = deadlineInfo(order);
  const cancelStatus = cancellationStatus(order);
  const role = { isBuyer: order.buyerId === meId, isSeller: order.sellerId === meId, isOwner };
  const [accepted, setAccepted] = useState(false);
  const held = issueOpen(order);
  const labelBusy = ['buying', 'review'].includes(order.labelState ?? '');
  const allActions = availableActions(order.state, role, held).filter(action => !labelBusy || !FINANCIAL_ACTIONS.includes(action)).filter(action => action !== 'ship' || !blocked);
  const actions = allActions.filter(a => !['receive', 'report_issue', 'resolve_issue'].includes(a));
  const run = (action: OrderActionName, extra?: { carrier: string; trackingNumber: string } | IssueExtra | { extensionDays: number }) => {
    const c = confirmCopy[action];
    if (c && !window.confirm(c)) return;
    setError('');
    act.mutate({ id: order.id, data: { action, ...extra } }, {
      onSuccess: updated => { setShipOpen(false); if (action === 'receive') setAccepted(true); if (updated && typeof updated === 'object' && 'id' in updated) qc.setQueryData<MarketplaceOrder[]>(getGetMarketplaceOrdersQueryKey(), old => old?.map(x => x.id === order.id ? { ...x, ...(updated as MarketplaceOrder) } : x)); void qc.invalidateQueries({ queryKey: getGetMarketplaceOrdersQueryKey() }); void qc.invalidateQueries({ queryKey: getGetListingsQueryKey() }); },
      onError: e => setError(errText(e, 'The action could not be completed. Refresh to check delivery and payout status.')),
      onSettled: () => {
        // Delivery is saved before a payout attempt; refresh even if Stripe then
        // fails, so confirmed ownership never stays hidden behind stale data.
        void qc.invalidateQueries({ queryKey: getGetMarketplaceOrdersQueryKey() });
        if (action === 'receive' || action === 'confirm_delivery') {
          for (const queryKey of [getGetBucketsQueryKey(), getGetCollectorSummaryQueryKey(),
            getGetMembersQueryKey(),
            getGetCollectorRankingsQueryKey(), getGetAdminStatsQueryKey()]) {
            void qc.invalidateQueries({ queryKey });
          }
          if (order.buyerId) void qc.invalidateQueries({ queryKey: getGetMemberQueryKey(order.buyerId) });
          void qc.invalidateQueries({ predicate: query => String(query.queryKey[0]).startsWith('/api/collectors/buckets/') });
        }
      },
    });
  };
  const submitShip = (e: FormEvent) => { e.preventDefault(); if (!carrier.trim() || !tracking.trim()) { setError('Carrier and tracking number are both required.'); return; } run('ship', { carrier: carrier.trim(), trackingNumber: tracking.trim() }); };
  const showMoney = role.isSeller || isOwner;
  const prefillLabelTracking = () => { setCarrier(order.carrier ?? 'USPS'); setTracking(order.trackingNumber ?? ''); setShipOpen(true); };
  return <article className="order-card surface" id={`order-${order.id}`} tabIndex={-1} data-testid={`card-order-${order.id}`}>
    <div className="listing-heading"><span className={`order-pill state-${order.state}`} data-testid={`status-order-${order.id}`}>{stateLabels[order.state] ?? order.state}</span><span className="listing-date">{new Date(order.createdAt).toLocaleDateString()}</span></div>
    <h3 className="story">{order.bucketName}</h3>
    {!!order.bundleItems?.length && <ul className="bundle-order-items" aria-label="Items in this bundle">
      {order.bundleItems.map(item=><li key={item.listingId} data-testid={`row-order-item-${order.id}-${item.listingId}`}>{orderItemLine(item)}</li>)}
    </ul>}
    <p className="order-parties">Buyer <strong>{order.buyerName}</strong>{role.isBuyer && ' (you)'} · Seller <strong>{order.sellerName}</strong>{role.isSeller && ' (you)'}</p>
    {order.printifyStatus && <p className="order-meta" data-testid={`text-printify-order-${order.id}`}>Print-on-demand tee{order.size ? <> · Size <strong>{order.size}</strong></> : ''} · Printify status: <strong>{order.printifyStatus.replace(/_/g, ' ')}</strong> · printed and shipped by Printify</p>}
    <div className="money-grid">
      <span>Item {centsLabel(order.itemCents)}</span><span>Shipping{order.shippingEstimated ? ' (estimated)' : ''} {centsLabel(order.shippingCents)}</span><strong>Total {centsLabel(order.grossCents)}</strong>
      {showMoney && <>{order.feeModel ? <><span>Platform fee {centsLabel(order.platformFeeCents ?? 0)}</span><span>Processing fee {centsLabel(order.processingFeeCents ?? 0)}</span></> : <span>Previously agreed seller fees {centsLabel(order.feeCents ?? 0)}</span>}{(order.postageCents ?? 0) > 0 && <span data-testid={`text-postage-${order.id}`}>Label postage {centsLabel(order.postageCents ?? 0)}</span>}<strong>{order.actualPayoutCents != null ? 'Net before cancellation arrears' : 'Seller net'} {centsLabel(order.netCents ?? 0)}</strong>{sellerMoneyLines(order, showMoney).map(l => l.strong ? <strong key={l.testId} data-testid={`text-${l.testId}-${order.id}`}>{l.label} {centsLabel(l.cents)}</strong> : <span key={l.testId} data-testid={`text-${l.testId}-${order.id}`}>{l.label} {centsLabel(l.cents)}</span>)}</>}
    </div>
    {showMoney && payoutNote(order) && <p className="order-meta" data-testid={`text-payout-note-${order.id}`}>{payoutNote(order)}</p>}
    {deadline.kind !== 'legacy' && (role.isBuyer || role.isSeller || isOwner) && <p className="order-meta" data-testid={`text-ship-by-${order.id}`}>Ship-by target {deadline.shipBy.toLocaleString()}{deadline.kind === 'open' ? ` · ${formatTimeLeft(deadline.msLeft)}` : deadline.kind === 'met' ? ' · shipped' : ' · target passed; order remains active'}</p>}
    {showMoney && refundErrorOf(order) && <p className="form-error" role="alert" data-testid={`status-cancellation-error-${order.id}`}><AlertTriangle size={15} /> A previous refund attempt was not confirmed: {refundErrorOf(order)} No refund is recorded. The owner must verify Stripe before restoring this order; automatic deadline refunds are no longer retried.</p>}
    {cancelStatus !== 'none' && (role.isBuyer || role.isSeller || isOwner) && <p className="market-warning" data-testid={`status-cancellation-${order.id}`}><AlertTriangle size={15} /> {cancelStatus === 'refunded' && role.isBuyer ? 'This order was canceled and fully refunded.' : cancellationStatusCopy[cancelStatus]}</p>}
    <RestoreOrderDeadline order={order} isOwner={isOwner} />
    <OrderTracking order={order} />
    <OrderTrackingEditor order={order} isOwner={isOwner} />
    {isOwner && <OrderReassignment order={order} />}
    {role.isBuyer && <p className="order-meta">Purchased catalog popcorn buckets are automatically added to your collection when delivery is confirmed.</p>}
    {(role.isSeller || isOwner || role.isBuyer) && order.state !== 'listed' && <p className="order-meta">Ship to: <Address details={order.shippingDetails} /></p>}
    <p className="order-meta">{[['Paid', order.paidAt], ['Shipped', order.shippedAt], ['Delivered', order.deliveredAt], ['Released', order.releasedAt], ['Refunded', order.refundedAt]].filter(([, v]) => v).map(([k, v]) => `${k} ${new Date(v as string).toLocaleDateString()}`).join(' · ')}</p>
    {isOwner && (order.transferId || order.refundId) && <p className="order-meta">{order.transferId && `Transfer ${order.transferId}`} {order.refundId && `Refund ${order.refundId}`}</p>}
    {order.state === 'refund_pending' && cancelStatus === 'none' && <p className="market-warning">Refund requested with Stripe. It may take several days to complete.</p>}
    {order.manuallyArchived && <p className="order-meta" data-testid={`text-external-archive-${order.id}`}>Owner-archived as completed outside the app. This does not record or change a Stripe payout.</p>}
    {order.state === 'listed' && role.isSeller && <p className="order-meta" data-testid={`text-unpaid-inventory-hold-${order.id}`}>Inventory is held while checkout is open. Cancel this unpaid checkout to expire the payment session and return the items to your listings. The buyer’s delivery address stays hidden until payment is confirmed.</p>}
    {['refund_failed', 'partial_refund_review', 'disputed'].includes(order.state) && <p className="market-warning">Funds release is blocked. The owner must review this payment in Stripe and resolve the refund or dispute.</p>}
    <DeliveryIssueNotice order={order} />
    {order.state === 'delivered' && order.deliveredAt && !order.deliveryIssue && !order.releasedAt && <p className="order-meta" data-testid={`text-auto-release-${order.id}`}>If the buyer does not report a problem, funds are scheduled to release automatically {new Date(new Date(order.deliveredAt).getTime() + 24 * 60 * 60 * 1000).toLocaleString()}. Buyer acceptance can release them sooner.</p>}
    {role.isBuyer && <DeliveryDecision key={order.state} order={order} canAccept={allActions.includes('receive')} canReport={allActions.includes('report_issue')} pending={act.isPending} run={run} contactSeller={['paid', 'shipped', 'delivered', 'released'].includes(order.state)} />}
    {allActions.includes('resolve_issue') && <ResolveIssueForm order={order} pending={act.isPending} run={run} />}
    {accepted && role.isBuyer && <p className="success-message" role="status" data-testid={`text-accepted-${order.id}`}>Delivery accepted. {order.canReview ? 'If you like, leave the seller feedback below. It is optional.' : 'Thank you.'}</p>}
    {showMoney && !blocked && <ShippingLabelPanel order={order} isOwner={isOwner} onUseTracking={role.isSeller || isOwner ? prefillLabelTracking : undefined} />}
    {shipOpen && !blocked && <form className="ship-form" onSubmit={submitShip}><label>Carrier<input className="input-night" maxLength={100} value={carrier} onChange={e => setCarrier(e.target.value)} data-testid={`input-carrier-${order.id}`} /></label><label>Tracking number<input className="input-night" maxLength={200} value={tracking} onChange={e => setTracking(e.target.value)} data-testid={`input-tracking-${order.id}`} /></label><button className="button-gold" disabled={act.isPending} data-testid={`button-submit-ship-${order.id}`}>{act.isPending ? 'Saving…' : 'Save shipment'}</button></form>}
    {actions.length > 0 && <div className="order-actions">{actions.map(a => <button key={a} className={a === 'refund' || a === 'cancel' ? 'small-action danger-action' : a === 'verify' ? 'button-quiet' : 'button-gold'} disabled={act.isPending} onClick={() => a === 'ship' ? setShipOpen(!shipOpen) : run(a)} data-testid={`button-${a}-${order.id}`}>{a === 'verify' && <RefreshCw size={14} />}{a === 'receive' && <PackageCheck size={14} />}{act.isPending && act.variables?.data.action === a ? 'Working…' : actionLabel[a]}</button>)}</div>}
    {isOwner && (order.manuallyArchived || (['paid', 'shipped', 'delivered'].includes(order.state) && !order.releasedAt && !order.transferId)) &&
      <div className="order-actions">
        <button className={order.manuallyArchived ? 'button-quiet' : 'button-gold'} disabled={act.isPending}
          onClick={() => run(order.manuallyArchived ? 'restore_external_archive' : 'archive_external')}
          data-testid={`button-${order.manuallyArchived ? 'restore-archive' : 'archive-external'}-${order.id}`}>
          {act.isPending && ['archive_external', 'restore_external_archive'].includes(act.variables?.data.action ?? '')
            ? 'Working…' : actionLabel[order.manuallyArchived ? 'restore_external_archive' : 'archive_external']}
        </button>
      </div>}
    {error && <p className="form-error" role="alert">{error}</p>}
    <BuyerSellerReview key={`${order.id}-${meId ?? ''}`} order={order} meId={meId} />
  </article>;
}

function OrdersList({ meId, isOwner, empty, folders = false }: { meId?: string; isOwner: boolean; empty: string; folders?: boolean }) {
  const { data, isLoading, isError, refetch } = useGetMarketplaceOrders({ query: { queryKey: getGetMarketplaceOrdersQueryKey(), refetchInterval: 30_000 } });
  if (isLoading) return <div className="loading-grid" aria-label="Loading"><div className="skeleton skeleton-wide" /><div className="skeleton" /></div>;
  if (isError) return <div className="empty-panel"><p>Orders could not be loaded.</p><button className="button-quiet" onClick={() => void refetch()}>Try again</button></div>;
  if (!data?.length && !folders) return <div className="empty-panel"><ShieldCheck size={24} /><p>{empty}</p></div>;
  const target = new URLSearchParams(window.location.search).get('order');
  const ordered = target ? [...(data ?? [])].sort((a,b) => Number(b.id === target)-Number(a.id === target)) : data ?? [];
  if (folders) return <OrderFolders key={meId ?? 'guest'} orders={ordered} targetId={target}
    renderOrder={o => <OrderCard key={o.id} order={o} meId={meId} isOwner={isOwner} />} />;
  return <div className="order-grid">{ordered.map(o => <OrderCard key={o.id} order={o} meId={meId} isOwner={isOwner} />)}</div>;
}

export function OrdersPage({ meId, isOwner }: { meId?: string; isOwner: boolean }) {
  const checkout = new URLSearchParams(window.location.search).get('checkout');
  return <>
    <Link href="/listings" className="back-link">Back to marketplace</Link>
    <div className="title-block reveal"><div><div className="eyebrow">THE COLLECTOR EXCHANGE</div><h1 className="story">My orders</h1><p className="intro-copy">Purchases and sales, from checkout to delivery.</p></div></div>
    {checkout === 'success' && <p className="community-note" data-testid="status-checkout">Checkout returned. Your order will appear here after Stripe confirms payment.</p>}
    {checkout === 'canceled' && <p className="community-note" data-testid="status-checkout">You left Checkout. No order will appear unless payment is completed.</p>}
    <CancellationBalance />
    <OrdersList meId={meId} isOwner={isOwner} folders empty="No orders yet. Purchases and sales will appear here." />
  </>;
}

export function AdminOrders({ meId }: { meId?: string }) {
  return <section className="admin-members"><div className="title-block"><div><div className="eyebrow">MARKETPLACE</div><h2 className="story">All orders</h2><p className="intro-copy">Confirm delivery only after checking tracking. Buyer acceptance releases funds sooner; otherwise eligible orders auto-release after 24 hours without a reported issue.</p></div></div><OrdersList meId={meId} isOwner empty="No marketplace orders have been placed." /></section>;
}
