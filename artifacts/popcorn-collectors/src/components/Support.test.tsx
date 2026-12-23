import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SupportPage } from "./Support";

const { mutate, toast } = vi.hoisted(() => ({
  mutate: vi.fn(),
  toast: vi.fn(),
}));

vi.mock("@workspace/api-client-react", () => ({
  useSubmitSupportMessage: () => ({ mutate, isPending: false }),
  getGetAdminSupportMessagesQueryKey: () => ["/support/messages"],
  getGetSupportUnreadCountQueryKey: () => ["/support/unread-count"],
  useGetAdminSupportMessages: () => ({ data: [], isLoading: false, isError: false, refetch: vi.fn() }),
  useMarkAdminSupportMessageRead: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock("@/hooks/use-toast", () => ({ toast }));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries: vi.fn() }) }));

afterEach(cleanup);
beforeEach(() => {
  mutate.mockReset();
  toast.mockReset();
});

describe("member support form", () => {
  it("renders optional subject and message inputs and submits through the API hook", () => {
    render(<SupportPage />);
    expect(screen.getByRole("heading", { name: "Support" })).toBeTruthy();
    expect(screen.getByTestId("input-support-subject")).toBeTruthy();
    expect(screen.getByTestId("input-support-message")).toBeTruthy();

    fireEvent.change(screen.getByTestId("input-support-subject"), { target: { value: " Login issue " } });
    fireEvent.change(screen.getByTestId("input-support-message"), { target: { value: " I cannot sign in. " } });
    fireEvent.submit(screen.getByTestId("form-support"));

    expect(mutate).toHaveBeenCalledTimes(1);
    expect(mutate.mock.calls[0][0]).toEqual({
      data: { subject: "Login issue", message: "I cannot sign in." },
    });
    const options = mutate.mock.calls[0][1] as { onSuccess: () => void };
    act(() => options.onSuccess());
    expect(toast).toHaveBeenCalledWith({
      title: "Message sent",
      description: "The support team received your message.",
    });
    expect((screen.getByTestId("input-support-subject") as HTMLInputElement).value).toBe("");
    expect((screen.getByTestId("input-support-message") as HTMLTextAreaElement).value).toBe("");
  });
});
