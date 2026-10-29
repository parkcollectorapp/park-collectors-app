import { ExternalLink, Truck } from 'lucide-react';
import type { MarketplaceOrder } from '@workspace/api-client-react';

export function carrierTrackingUrl(carrier: string | null, tracking: string | null): string | null {
  if (!carrier?.trim() || !tracking?.trim()) return null;
  const name = carrier.toLowerCase().replace(/[^a-z0-9]/g, '');
  const number = encodeURIComponent(tracking.trim());
  if (name.startsWith('usps') || name === 'unitedstatespostalservice') {
    return `https://tools.usps.com/go/TrackConfirmAction?tLabels=${number}`;
  }
  if (name.startsWith('ups') || name === 'unitedparcelservice') {
    return `https://www.ups.com/track?loc=en_US&tracknum=${number}`;
  }
  if (name.startsWith('fedex') || name === 'federalexpress') {
    return `https://www.fedex.com/fedextrack/?trknbr=${number}`;
  }
  if (name.startsWith('dhl')) {
    return `https://www.dhl.com/us-en/home/tracking.html?tracking-id=${number}`;
  }
  return null;
}

export function OrderTracking({ order }: { order: Pick<MarketplaceOrder, 'id' | 'state' | 'carrier' | 'trackingNumber'> }) {
  const number = order.trackingNumber?.trim();
  const carrier = order.carrier?.trim();
  const url = carrierTrackingUrl(carrier ?? null, number ?? null);
  return <section className="order-tracking" aria-label="Shipment tracking" data-testid={`tracking-order-${order.id}`}>
    <h4><Truck size={18} aria-hidden="true" /> Shipment tracking</h4>
    {carrier && <p><strong>Carrier:</strong> {carrier}</p>}
    {number ? <>
      <p><strong>Tracking number:</strong> <span className="order-tracking-number">{number}</span></p>
      {url && <a className="button-quiet order-tracking-link" href={url} target="_blank" rel="noopener noreferrer">
        Track package <ExternalLink size={14} aria-hidden="true" />
      </a>}
      {order.state === 'paid' && <p className="order-meta">Label or tracking added — awaiting shipment confirmation. A shipping label alone does not mean the package has shipped.</p>}
      {order.state === 'shipped' && <p className="order-meta">Shipment confirmed.{url ? ' Open carrier tracking for the latest delivery updates.' : ' Use this number on the carrier’s website for delivery updates.'}</p>}
      {(order.state === 'delivered' || order.state === 'released') && <p className="order-meta">Delivery confirmed.</p>}
      {!url && order.state !== 'shipped' && <p className="order-meta">Use this tracking number on the carrier’s website.</p>}
    </> : <p className="order-meta">Tracking hasn’t been added yet. It will appear here when the seller adds tracking or purchases a shipping label.</p>}
  </section>;
}
