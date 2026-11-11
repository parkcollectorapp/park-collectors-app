export function NotificationCountBadge({ count }: { count?: number }) {
  return count && count > 0
    ? <span className="nav-count" aria-label={`${count} unread notifications`} data-testid="badge-unread-notifications">{count > 99 ? '99+' : count}</span>
    : null;
}
