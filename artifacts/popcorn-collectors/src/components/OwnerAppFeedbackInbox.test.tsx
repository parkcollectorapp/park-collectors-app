import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const query = vi.hoisted(() => ({
  data: undefined as unknown,
  isLoading: false,
  isError: false,
  refetch: vi.fn(),
  options: undefined as unknown,
}));

vi.mock("@workspace/api-client-react", () => ({
  getGetOwnerAppFeedbackQueryKey: () => ["/admin/app-feedback"],
  useGetOwnerAppFeedback: (options: unknown) => {
    query.options = options;
    return query;
  },
}));

import { OwnerAppFeedbackInbox } from "./OwnerAppFeedbackInbox";

afterEach(() => {
  cleanup();
  query.data = undefined;
  query.isLoading = false;
  query.isError = false;
  query.refetch.mockReset();
});

describe("OwnerAppFeedbackInbox", () => {
  it("does not fetch without an owner identity", () => {
    render(<OwnerAppFeedbackInbox />);
    expect((query.options as { query: { enabled: boolean } }).query.enabled).toBe(false);
  });

  it("shows owner-only ratings and member comments without email fields", () => {
    query.data = [{
      memberId: "member-1",
      memberName: "Pat Collector",
      rating: 5,
      likes: "The new release catalog",
      dislikes: null,
      improvements: "More filters",
      submittedAt: "2026-12-14T10:00:00.000Z",
      emailStatus: "sent" as const,
      emailSentAt: "2026-12-14T10:01:00.000Z",
    }];
    render(<OwnerAppFeedbackInbox ownerId="owner-1" />);
    expect(screen.getByText("Pat Collector")).toBeTruthy();
    expect(screen.getByText("The new release catalog")).toBeTruthy();
    expect(screen.getByText("More filters")).toBeTruthy();
    expect(screen.getByText(/Email sent/)).toBeTruthy();
    expect(screen.queryByText(/@/)).toBeNull();
  });

  it("offers a retry when feedback fails to load", () => {
    query.isError = true;
    render(<OwnerAppFeedbackInbox ownerId="owner-1" />);
    fireEvent.click(screen.getByRole("button", { name: /Try again/ }));
    expect(query.refetch).toHaveBeenCalled();
  });
});
