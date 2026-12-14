import { useState, type ReactNode } from 'react';
import type { MarketplaceOrder } from '@workspace/api-client-react';

export type OrderFolder = 'current' | 'past' | 'cancelled';
export function folderForOrder(order: MarketplaceOrder): OrderFolder {
  if (['canceled', 'cancelled', 'refunded'].includes(order.state)) return 'cancelled';
  if (order.manuallyArchived) return 'past';
  if (order.state === 'released' && order.releasedAt && order.deliveredAt &&
    (order.buyerAcceptedDelivery || order.review?.isAutomatic) &&
    !(order.deliveryIssue && !order.deliveryIssue.resolvedAt)) return 'past';
  return 'current';
}

const folders: { key: OrderFolder; label: string; empty: string }[] = [
  { key: 'current', label: 'Current orders', empty: 'No current orders. Orders stay here until seller funds are released or the order is otherwise closed.' },
  { key: 'past', label: 'Past orders', empty: 'No past orders yet. Delivered orders with released seller payouts and owner-recorded external completions will appear here.' },
  { key: 'cancelled', label: 'Cancelled orders', empty: 'No cancelled orders. Cancelled and fully refunded orders will appear here.' },
];

/** Folders are derived from saved order facts: nothing is deleted or moved in storage. */
export function OrderFolders({ orders, targetId, renderOrder }: {
  orders: MarketplaceOrder[]; targetId?: string | null; renderOrder: (order: MarketplaceOrder) => ReactNode;
}) {
  const [selected, setSelected] = useState<OrderFolder | null>(null);
  const target = targetId ? orders.find(order => order.id === targetId) : null;
  const active = selected ?? (target ? folderForOrder(target) : 'current');
  const groups: Record<OrderFolder, MarketplaceOrder[]> = { current: [], past: [], cancelled: [] };
  for (const order of orders) groups[folderForOrder(order)].push(order);
  return <section aria-label="Order history">
    <div className="order-folder-nav" role="group" aria-label="Order folders">
      {folders.map(folder => <button key={folder.key} type="button"
        className={`button-quiet order-folder-button${active === folder.key ? ' is-active' : ''}`}
        aria-pressed={active === folder.key} aria-controls="my-order-folder-content"
        onClick={() => setSelected(folder.key)}>
        {folder.label} <span>({groups[folder.key].length})</span>
      </button>)}
    </div>
    <div id="my-order-folder-content" aria-live="polite">
      <h2 className="story order-folder-title">{folders.find(folder => folder.key === active)!.label}</h2>
      {groups[active].length ? <div className="order-grid">{groups[active].map(renderOrder)}</div>
        : <div className="empty-panel"><p>{folders.find(folder => folder.key === active)!.empty}</p></div>}
    </div>
  </section>;
}
