import { RefreshCw, Truck } from 'lucide-react';
import { getGetOrderTrackingQueryKey, useGetOrderTracking, type MarketplaceOrder } from '@workspace/api-client-react';

const STATUS: Record<string, string> = {
  not_connected: 'Live tracking not connected',
  unknown: 'Awaiting carrier update', pre_transit: 'Label created — awaiting carrier',
  in_transit: 'In transit', out_for_delivery: 'Out for delivery', delivered: 'Delivered',
  available_for_pickup: 'Available for pickup', return_to_sender: 'Returning to sender',
  failure: 'Delivery exception', cancelled: 'Tracking cancelled', error: 'Carrier update unavailable',
};
function displayDate(value: string | null) {
  if (!value || !Number.isFinite(Date.parse(value))) return null;
  return new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

export function OrderTracking({ order }: { order: Pick<MarketplaceOrder, 'id' | 'state' | 'carrier' | 'trackingNumber'> }) {
  const number = order.trackingNumber?.trim();
  const tracking = useGetOrderTracking(order.id, { query: {
    queryKey: [...getGetOrderTrackingQueryKey(order.id), order.carrier, number],
    enabled: Boolean(number), staleTime: 60_000, refetchInterval: 300_000,
    refetchIntervalInBackground: false, retry: false,
  } });
  const progress = tracking.data;
  const carrierDeliveredPendingConfirmation = progress?.status === 'delivered'
    && !progress.testMode && !['delivered', 'released'].includes(order.state);
  return <section className="order-tracking" aria-label="Shipment tracking" data-testid={`tracking-order-${order.id}`}>
    <h4><Truck size={18} aria-hidden="true" /> Shipment tracking</h4>
    {order.carrier && <p><strong>Carrier:</strong> {order.carrier}</p>}
    {number ? <>
      <p><strong>Tracking number:</strong> <span className="order-tracking-number">{number}</span></p>
      {order.state === 'paid' && !carrierDeliveredPendingConfirmation && <p className="order-meta">Label or tracking added — awaiting shipment confirmation. A shipping label alone does not mean the package has shipped.</p>}
      {(order.state === 'delivered' || order.state === 'released') && <p className="order-meta">Receipt confirmed for this order.</p>}
      {tracking.isLoading && <p role="status">Loading carrier updates…</p>}
      {tracking.isError && <p role="alert">Carrier updates are temporarily unavailable. Please try again shortly.</p>}
      {progress && <div className="order-tracking-progress" aria-live="polite">
        {progress.testMode && <p className="market-warning">Test tracking — these are simulated carrier updates, not a live shipment.</p>}
        <p className="order-tracking-status"><strong>{carrierDeliveredPendingConfirmation ? 'Carrier reports delivered — buyer confirmation pending' : STATUS[progress.status] ?? 'Carrier update'}</strong></p>
        {progress.estimatedDelivery && <p><strong>Estimated arrival:</strong> {displayDate(progress.estimatedDelivery)} (carrier estimate)</p>}
        {progress.message && <p className="order-meta">{progress.message}</p>}
        {progress.events.length > 0 && <details className="order-tracking-history" open>
          <summary>Tracking history ({progress.events.length})</summary>
          <ol>{progress.events.map((event, index) => <li key={`${event.occurredAt}-${index}`}>
            <strong>{event.message}</strong>
            {event.location && <span>{event.location}</span>}
            {event.occurredAt && <time dateTime={event.occurredAt}>{displayDate(event.occurredAt)}</time>}
          </li>)}</ol>
        </details>}
        <p className="order-meta">
          {progress.updatedAt && <>Carrier updated: {displayDate(progress.updatedAt)}. </>}
          Checked: {displayDate(progress.checkedAt)}. Updates may take a few minutes to appear.
        </p>
      </div>}
      <button type="button" className="button-quiet order-tracking-link" onClick={() => { void tracking.refetch(); }} disabled={tracking.isFetching}>
        <RefreshCw size={14} aria-hidden="true" /> {tracking.isFetching ? 'Checking tracking…' : 'Refresh tracking'}
      </button>
      <p className="order-meta">{carrierDeliveredPendingConfirmation
        ? 'The buyer should confirm only after receiving and inspecting the item. Carrier tracking does not release seller funds.'
        : 'Carrier updates do not confirm receipt or release seller funds. The buyer still confirms receipt in the order.'}</p>
    </> : <p className="order-meta">Tracking hasn’t been added yet. It will appear here when the seller adds tracking or purchases a shipping label.</p>}
  </section>;
}
