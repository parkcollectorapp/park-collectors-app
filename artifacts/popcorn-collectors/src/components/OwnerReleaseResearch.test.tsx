import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useGetReleaseResearchInbox, useReviewReleaseResearchFinding, useRunOwnerReleaseResearch } from "@workspace/api-client-react";
import { OwnerReleaseResearch } from "./OwnerReleaseResearch";

vi.mock("@workspace/api-client-react", () => ({
  getGetReleaseResearchInboxQueryKey: (p?: unknown) => ["/research", ...(p ? [p] : [])],
  useGetReleaseResearchInbox: vi.fn(),
  useRunOwnerReleaseResearch: vi.fn(),
  useReviewReleaseResearchFinding: vi.fn(),
}));

const finding = {
  id: "f1", title: "New popcorn bucket at Tokyo", url: "javascript:alert(1)", summary: "<b>x</b>", sourceImageUrl: null,
  categories: ["popcorn buckets"], scopes: ["international"], status: "pending",
  discoveredAt: "2026-01-01T00:00:00Z", lastSeenAt: "2026-01-02T00:00:00Z", reviewedAt: null,
  publishedItemId: null, publishedCategory: null,
};
const run = { day: "2026-01-02", status: "partial", startedAt: "2026-01-02T11:00:00Z", finishedAt: null, queriesCompleted: 5, queriesTotal: 14, findingsAdded: 1, productsPublished: 0, errors: ["One search timed out"] };

function setup(over: Record<string, unknown> = {}) {
  const runMut = { mutateAsync: vi.fn().mockResolvedValue(run), isPending: false };
  const revMut = { mutateAsync: vi.fn().mockResolvedValue({}), isPending: false };
  vi.mocked(useGetReleaseResearchInbox).mockReturnValue({ data: { runs: [run], findings: [finding], total: 1 }, isLoading: false, isError: false, isFetching: false, refetch: vi.fn(), ...over } as never);
  vi.mocked(useRunOwnerReleaseResearch).mockReturnValue(runMut as never);
  vi.mocked(useReviewReleaseResearchFinding).mockReturnValue(revMut as never);
  render(<QueryClientProvider client={new QueryClient()}><OwnerReleaseResearch ownerId="owner-1" /></QueryClientProvider>);
  return { runMut, revMut };
}

afterEach(() => cleanup());

describe("owner release research", () => {
  it("states that sources are not catalog entries and schedule is inactive", () => {
    setup();
    expect(screen.getByTestId("notice-not-catalog").textContent).toMatch(/Only exact, well-sourced releases/);
    expect(screen.getByTestId("text-schedule-status").textContent).toMatch(/manual run alone does not confirm the schedule/);
    expect(screen.getByTestId("errors-run-2026-01-02").textContent).toContain("One search timed out");
    expect(screen.queryByTestId("link-finding-f1")).toBeNull();
    expect(screen.getByText("<b>x</b>")).toBeTruthy();
  });

  it("scopes query key to owner and reviews findings", async () => {
    const { revMut } = setup();
    const opts = vi.mocked(useGetReleaseResearchInbox).mock.calls[0][1] as { query: { queryKey: unknown[] } };
    expect(opts.query.queryKey).toContain("owner-1");
    fireEvent.click(screen.getByTestId("button-review-approved-f1"));
    await waitFor(() => expect(revMut.mutateAsync).toHaveBeenCalledWith({ id: "f1", data: { status: "approved" } }));
    expect(screen.getByTestId("button-review-rejected-f1").textContent).toBe("Dismiss");
  });

  it("runs search once and shows retry on error", async () => {
    const { runMut } = setup();
    runMut.mutateAsync.mockRejectedValueOnce(new Error("Search service down"));
    fireEvent.click(screen.getByTestId("button-run-research"));
    fireEvent.click(screen.getByTestId("button-run-research"));
    await screen.findByTestId("error-run-research");
    expect(runMut.mutateAsync).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("button-retry-run")).toBeTruthy();
  });

  it("shows error state with retry", () => {
    setup({ data: undefined, isError: true });
    expect(screen.getByTestId("button-retry-research")).toBeTruthy();
  });
});
