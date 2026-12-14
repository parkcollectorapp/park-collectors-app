import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  getGetMarketplaceOrdersQueryKey,
  getGetOrderReassignmentOptionsQueryKey,
  useGetOrderReassignmentOptions,
  useReassignMarketplaceOrder,
} from "@workspace/api-client-react";
import type { MarketplaceOrder } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { apiFailure } from "@/components/CollectorProfileGate";

const formSchema = z.object({ sellerId: z.string().min(1, "Choose a new seller.") });
type FormValues = z.infer<typeof formSchema>;

function canReassign(order: MarketplaceOrder) {
  return order.state === "paid" && Boolean(order.paidAt) && !order.shippedAt &&
    !order.deliveredAt && !order.releasedAt && !order.transferId && !order.refundId &&
    !order.carrier && !order.trackingNumber && order.labelState !== "purchased" &&
    !order.labelPurchasedAt && !order.deliveryIssue;
}

export function OrderReassignment({ order }: { order: MarketplaceOrder }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const queryClient = useQueryClient();
  const options = useGetOrderReassignmentOptions(order.id, {
    query: {
      enabled: open,
      queryKey: getGetOrderReassignmentOptionsQueryKey(order.id),
      staleTime: 0,
    },
  });
  const mutation = useReassignMarketplaceOrder();
  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { sellerId: "" },
  });

  useEffect(() => {
    const candidates = options.data?.candidates ?? [];
    if (!open || form.getValues("sellerId") || candidates.length === 0) return;
    const requested = candidates.filter(candidate => ["mitch", "mitch white"].includes(candidate.name.trim().toLowerCase()));
    form.setValue("sellerId", requested.length === 1 ? requested[0].id : "");
  }, [form.getValues, form.setValue, open, options.data]);

  if (!canReassign(order)) return null;

  const submit = form.handleSubmit(values => {
    const target = options.data?.candidates.find(candidate => candidate.id === values.sellerId);
    if (!target) {
      setError("Choose a current payout-connected member.");
      return;
    }
    const confirmed = window.confirm(
      `Reassign ${order.bucketName} from ${order.sellerName} to ${target.name}?\n\nThis changes who fulfills the order and who receives its future Stripe payout. Funds are not released by this change; after delivery, buyer acceptance releases them sooner or the 24-hour no-response rule applies if no issue is reported.`,
    );
    if (!confirmed) return;
    setError("");
    setStatus("");
    mutation.mutate(
      { id: order.id, data: { sellerId: target.id, expectedSellerId: order.sellerId } },
      {
        onSuccess: updated => {
          queryClient.setQueryData<MarketplaceOrder[]>(getGetMarketplaceOrdersQueryKey(), old =>
            old?.map(existing => existing.id === order.id ? { ...existing, ...updated } : existing));
          void queryClient.invalidateQueries({ queryKey: getGetMarketplaceOrdersQueryKey() });
          setStatus(`Assigned to ${updated.sellerName}. Future payout will go to their connected Stripe account.`);
          setOpen(false);
          form.reset({ sellerId: "" });
        },
        onError: cause => setError(apiFailure(cause).data?.error ?? "The order could not be reassigned. Refresh before trying again."),
      },
    );
  });

  return <div className="order-reassignment" data-testid={`panel-reassignment-${order.id}`}>
    {!open ? <button type="button" className="button-quiet" onClick={() => { setError(""); setOpen(true); }}
      data-testid={`button-reassign-seller-${order.id}`}>Reassign seller</button> : <>
      <p className="order-reassignment-warning" data-testid={`text-reassignment-warning-${order.id}`}>
        This changes both fulfillment responsibility and the Stripe payout destination. It does not release funds; after delivery, buyer acceptance releases them sooner or the 24-hour no-response rule applies if no issue is reported.
      </p>
      {options.isLoading ? <p role="status">Loading payout-connected sellers…</p> : options.isError || !options.data ? (
        <div><p className="form-error" role="alert">{apiFailure(options.error).data?.error ?? "Seller choices could not be loaded."}</p>
          <button type="button" className="button-quiet" onClick={() => void options.refetch()} data-testid={`button-retry-reassignment-${order.id}`}>Try again</button>
        </div>
      ) : options.data.candidates.length === 0 ? <p className="order-meta">No other payout-connected members are available for this order.</p> : (
        <Form {...form}>
          <form className="order-reassignment-form" onSubmit={submit} data-testid={`form-reassignment-${order.id}`}>
            <FormField control={form.control} name="sellerId" render={({ field }) => (
              <FormItem>
                <FormLabel>New seller and payout recipient</FormLabel>
                <FormControl>
                  <select {...field} className="input-night" data-testid={`select-reassignment-seller-${order.id}`}>
                    <option value="">Choose a seller</option>
                    {options.data.candidates.map(candidate => <option key={candidate.id} value={candidate.id}>{candidate.name}</option>)}
                  </select>
                </FormControl>
                <FormMessage />
              </FormItem>
            )} />
            <div className="order-actions">
              <button className="button-gold" type="submit" disabled={mutation.isPending || !form.watch("sellerId")}
                data-testid={`button-confirm-reassignment-${order.id}`}>{mutation.isPending ? "Reassigning…" : "Confirm reassignment"}</button>
              <button className="button-quiet" type="button" disabled={mutation.isPending}
                onClick={() => { setOpen(false); form.reset({ sellerId: "" }); }}
                data-testid={`button-cancel-reassignment-${order.id}`}>Keep current seller</button>
            </div>
          </form>
        </Form>
      )}
    </>}
    {error && <p className="form-error" role="alert" data-testid={`status-reassignment-error-${order.id}`}>{error}</p>}
    {status && <p className="success-message" role="status" data-testid={`status-reassignment-success-${order.id}`}>{status}</p>}
  </div>;
}
