import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  useUpdateOrderTracking, getGetMarketplaceOrdersQueryKey, getGetOrderTrackingQueryKey,
  type MarketplaceOrder, type OrderTrackingCorrection,
} from '@workspace/api-client-react';
import { apiFailure } from './CollectorProfileGate';

export function OrderTrackingEditor({ order, isOwner }: { order: MarketplaceOrder; isOwner: boolean }) {
  const qc = useQueryClient();
  const mutation = useUpdateOrderTracking();
  const [open, setOpen] = useState(false);
  const [carrier, setCarrier] = useState<OrderTrackingCorrection['carrier']>('USPS');
  const [tracking, setTracking] = useState('');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  if (!isOwner || !['paid', 'shipped', 'delivered', 'released'].includes(order.state)
    || ['buying', 'review'].includes(order.labelState ?? '')) return null;
  const start = () => {
    const current = order.carrier?.toLowerCase();
    setCarrier(current === 'ups' ? 'UPS' : current === 'fedex' ? 'FedEx' : 'USPS');
    setTracking(order.trackingNumber ?? '');
    setError(''); setSaved(false); setOpen(true);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const number = tracking.replace(/\s/g, '').toUpperCase();
    if (!/^[A-Z0-9]{5,50}$/.test(number)) {
      setError('Enter a tracking number containing 5–50 letters or digits. Spaces are removed automatically.');
      return;
    }
    setError('');
    mutation.mutate({ id: order.id, data: { carrier, trackingNumber: number } }, {
      onSuccess: updated => {
        qc.setQueryData<MarketplaceOrder[]>(getGetMarketplaceOrdersQueryKey(),
          old => old?.map(item => item.id === updated.id ? updated : item));
        void qc.invalidateQueries({ queryKey: getGetMarketplaceOrdersQueryKey() });
        void qc.invalidateQueries({ queryKey: getGetOrderTrackingQueryKey(order.id) });
        setOpen(false); setSaved(true);
      },
      onError: failure => setError(apiFailure(failure).data?.error ?? 'Tracking could not be saved. Please try again.'),
    });
  };
  return <section aria-label="Owner tracking correction" className="order-tracking">
    {!open ? <button type="button" className="button-quiet" onClick={start}>Edit tracking</button>
      : <form onSubmit={submit} className="profile-form">
        <h4>Edit tracking</h4>
        <label>Carrier<select value={carrier} onChange={e => setCarrier(e.target.value as OrderTrackingCorrection['carrier'])} disabled={mutation.isPending}>
          <option value="USPS">USPS</option><option value="UPS">UPS</option><option value="FedEx">FedEx</option>
        </select></label>
        <label>Tracking number<input value={tracking} onChange={e => setTracking(e.target.value)}
          maxLength={100} required disabled={mutation.isPending} autoComplete="off" /></label>
        <p className="order-meta">Spaces are removed when saving. This does not change shipment or delivery status, buy a label, charge the buyer, or release funds.</p>
        {error && <p role="alert" className="error-message">{error}</p>}
        <div className="order-actions">
          <button type="submit" className="button-gold" disabled={mutation.isPending}>{mutation.isPending ? 'Saving…' : 'Save tracking'}</button>
          <button type="button" className="button-quiet" disabled={mutation.isPending} onClick={() => setOpen(false)}>Cancel</button>
        </div>
      </form>}
    {saved && <p role="status" className="success-message">Tracking saved without spaces. Order and payment status are unchanged.</p>}
  </section>;
}
