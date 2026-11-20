import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MarketplaceOrder } from "@workspace/api-client-react";

const mocks = vi.hoisted(() => ({
  mutate: vi.fn(),
  setQueryData: vi.fn(),
  invalidateQueries: vi.fn(),
  refetch: vi.fn(),
  options: { orderId: "order", currentSellerId: "jeremy", currentSellerName: "Jeremy", candidates: [{ id: "mitch", name: "Mitch" }] },
  pending: false,
}));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => mocks }));
vi.mock("@workspace/api-client-react", () => ({
  useGetOrderReassignmentOptions: () => ({
    data: mocks.options, isLoading: false, isError: false, refetch: mocks.refetch,
  }),
  useReassignMarketplaceOrder: () => ({ mutate: mocks.mutate, isPending: mocks.pending }),
  getGetMarketplaceOrdersQueryKey: () => ["orders"],
  getGetOrderReassignmentOptionsQueryKey: (id: string) => ["reassignment-options", id],
}));
vi.mock("@/components/CollectorProfileGate", () => ({
  apiFailure: (error: unknown) => ({ data: error }),
}));
import { OrderReassignment } from "./OrderReassignment";

const order = {
  id: "order", sellerId: "jeremy", sellerName: "Jeremy", bucketName: "Mickey Train Light-Up",
  state: "paid", paidAt: "2026-11-17T13:09:55.655Z", shippedAt: null, deliveredAt: null,
  releasedAt: null, transferId: null, refundId: null, trackingNumber: null,
  labelPurchasedAt: null, deliveryIssue: null,
} as MarketplaceOrder;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.pending = false;
  mocks.options = { orderId: "order", currentSellerId: "jeremy", currentSellerName: "Jeremy", candidates: [{ id: "mitch", name: "Mitch" }] };
});
afterEach(cleanup);

describe("owner order reassignment", () => {
  it("only offers reassignment before shipment and payout", () => {
    const { rerender } = render(<OrderReassignment order={order} />);
    expect(screen.getByRole("button", { name: "Reassign seller" })).toBeTruthy();
    rerender(<OrderReassignment order={{ ...order, state: "shipped" }} />);
    expect(screen.queryByRole("button", { name: "Reassign seller" })).toBeNull();
    rerender(<OrderReassignment order={{ ...order, transferId: "tr_123" }} />);
    expect(screen.queryByRole("button", { name: "Reassign seller" })).toBeNull();
    rerender(<OrderReassignment order={{ ...order, labelState: "purchased" }} />);
    expect(screen.queryByRole("button", { name: "Reassign seller" })).toBeNull();
  });

  it("requires confirmation and updates the order after the owner reassigns it", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<OrderReassignment order={order} />);
    fireEvent.click(screen.getByRole("button", { name: "Reassign seller" }));
    const select = await screen.findByLabelText("New seller and payout recipient");
    await waitFor(() => expect((select as HTMLSelectElement).value).toBe("mitch"));
    fireEvent.change(select, { target: { value: "mitch" } });
    expect(screen.getByRole("button", { name: "Confirm reassignment" }).hasAttribute("disabled")).toBe(false);
    fireEvent.submit(screen.getByTestId("form-reassignment-order"));
    await waitFor(() => expect(confirm).toHaveBeenCalledWith(expect.stringContaining("who receives its future Stripe payout")));
    expect(mocks.mutate).toHaveBeenCalledWith({ id: "order", data: { sellerId: "mitch", expectedSellerId: "jeremy" } }, expect.any(Object));
    const updated = { ...order, sellerId: "mitch", sellerName: "Mitch" };
    act(() => mocks.mutate.mock.calls[0][1].onSuccess(updated));
    expect(mocks.setQueryData.mock.calls[0][1]([order])).toEqual([updated]);
    expect(mocks.invalidateQueries).toHaveBeenCalledWith({ queryKey: ["orders"] });
    expect(screen.getByRole("status").textContent).toContain("Future payout will go to their connected Stripe account");
    confirm.mockRestore();
  });

  it("does not change a seller when the owner cancels the browser confirmation", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<OrderReassignment order={order} />);
    fireEvent.click(screen.getByRole("button", { name: "Reassign seller" }));
    await screen.findByLabelText("New seller and payout recipient");
    fireEvent.click(screen.getByRole("button", { name: "Confirm reassignment" }));
    expect(mocks.mutate).not.toHaveBeenCalled();
  });
});
