import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetMarketplaceOrdersQueryKey,
  useActOnMarketplaceOrder,
} from "@workspace/api-client-react";
import type { MarketplaceOrder } from "@workspace/api-client-react";
import { apiFailure } from "@/components/CollectorProfileGate";

const RESTORE_DAYS = 10;

export function RestoreOrderDeadline({ order, isOwner }: { order: MarketplaceOrder; isOwner: boolean }) {
  const queryClient = useQueryClient();
  const mutation = useActOnMarketplaceOrder();
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  if (!isOwner || order.state !== "paid" || order.cancellationReason !== "shipping_deadline") return null;

  const restore = () => {
    const confirmed = window.confirm(
      `Keep ${order.bucketName} active for ${order.buyerName} and give ${order.sellerName} ${RESTORE_DAYS} more days to ship?\n\nThe app will verify that Stripe has no pending or completed refund first. The payment and seller assignment stay unchanged; after delivery, buyer acceptance releases funds sooner or the 24-hour no-response rule applies if no issue is reported.`,
    );
    if (!confirmed) return;
    setError("");
    setStatus("");
    mutation.mutate(
      { id: order.id, data: { action: "restore_deadline", extensionDays: RESTORE_DAYS } },
      {
        onSuccess: updated => {
          queryClient.setQueryData<MarketplaceOrder[]>(getGetMarketplaceOrdersQueryKey(), old =>
            old?.map(existing => existing.id === order.id ? { ...existing, ...updated } : existing));
          void queryClient.invalidateQueries({ queryKey: getGetMarketplaceOrdersQueryKey() });
          const deadline = updated.shipBy ? ` Mitch now has until ${new Date(updated.shipBy).toLocaleString()} to ship.` : "";
          setStatus(`The order is active again.${deadline}`);
        },
        onError: cause => setError(apiFailure(cause).data?.error ?? "The order could not be restored. Refresh and check its Stripe status before retrying."),
      },
    );
  };

  return <div className="order-reassignment" data-testid={`panel-restore-deadline-${order.id}`}>
    <p className="order-reassignment-warning">Give {order.sellerName} ten more days to ship. The app checks Stripe first; payment and seller assignment stay unchanged. After delivery, buyer acceptance releases funds sooner or the 24-hour no-response rule applies if no issue is reported.</p>
    <div className="order-actions">
      <button type="button" className="button-gold" disabled={mutation.isPending} onClick={restore}
        data-testid={`button-restore-deadline-${order.id}`}>
        {mutation.isPending ? "Checking Stripe…" : "Keep active · 10 more days"}
      </button>
    </div>
    {error && <p className="form-error" role="alert" data-testid={`status-restore-deadline-error-${order.id}`}>{error}</p>}
    {status && <p className="success-message" role="status" data-testid={`status-restore-deadline-success-${order.id}`}>{status}</p>}
  </div>;
}
