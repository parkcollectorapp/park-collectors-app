import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MarketplaceOrder } from "@workspace/api-client-react";

const mocks = vi.hoisted(() => ({
  mutate: vi.fn(),
  setQueryData: vi.fn(),
  invalidateQueries: vi.fn(),
  pending: false,
}));

vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => mocks }));
vi.mock("@workspace/api-client-react", () => ({
  useActOnMarketplaceOrder: () => ({ mutate: mocks.mutate, isPending: mocks.pending }),
  getGetMarketplaceOrdersQueryKey: () => ["orders"],
}));
vi.mock("@/components/CollectorProfileGate", () => ({
  apiFailure: (error: unknown) => ({ data: error }),
}));

import { RestoreOrderDeadline } from "./RestoreOrderDeadline";

const order = {
  id: "order", buyerName: "Brenda Torres", sellerName: "Mitch", bucketName: "Mickey Train Light-Up",
  state: "paid", cancellationReason: "shipping_deadline", shipBy: "2026-11-22T13:16:23.882Z",
} as MarketplaceOrder;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.pending = false;
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("owner deadline restoration", () => {
  it("shows only for the owner when a paid order is queued for deadline cancellation", () => {
    const { rerender } = render(<RestoreOrderDeadline order={order} isOwner />);
    expect(screen.getByRole("button", { name: "Keep active · 10 more days" })).toBeTruthy();
    rerender(<RestoreOrderDeadline order={order} isOwner={false} />);
    expect(screen.queryByRole("button", { name: "Keep active · 10 more days" })).toBeNull();
    rerender(<RestoreOrderDeadline order={{ ...order, state: "refunded" }} isOwner />);
    expect(screen.queryByRole("button", { name: "Keep active · 10 more days" })).toBeNull();
  });

  it("requires owner confirmation, keeps the payment and seller, and refreshes the order", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<RestoreOrderDeadline order={order} isOwner />);
    fireEvent.click(screen.getByRole("button", { name: "Keep active · 10 more days" }));
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("payment and seller assignment stay unchanged"));
    expect(mocks.mutate).toHaveBeenCalledWith(
      { id: "order", data: { action: "restore_deadline", extensionDays: 10 } },
      expect.any(Object),
    );
    const updated = { ...order, cancellationReason: null, shipBy: "2026-12-02T13:16:23.882Z" };
    act(() => mocks.mutate.mock.calls[0][1].onSuccess(updated));
    expect(mocks.setQueryData.mock.calls[0][1]([order])).toEqual([updated]);
    expect(mocks.invalidateQueries).toHaveBeenCalledWith({ queryKey: ["orders"] });
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Mitch now has until"));
    confirm.mockRestore();
  });

  it("does not send a request when the owner declines confirmation", () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<RestoreOrderDeadline order={order} isOwner />);
    fireEvent.click(screen.getByRole("button", { name: "Keep active · 10 more days" }));
    expect(mocks.mutate).not.toHaveBeenCalled();
  });

  it("shows a server error without changing the order cache", () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<RestoreOrderDeadline order={order} isOwner />);
    fireEvent.click(screen.getByRole("button", { name: "Keep active · 10 more days" }));
    act(() => mocks.mutate.mock.calls[0][1].onError({ error: "Stripe shows a pending refund." }));
    expect(screen.getByRole("alert").textContent).toContain("Stripe shows a pending refund");
    expect(mocks.setQueryData).not.toHaveBeenCalled();
  });
});
