import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  reports: [] as unknown[],
  review: vi.fn(),
  invalidate: vi.fn(),
}));

vi.mock("wouter", () => ({
  Link: ({ href, children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => <a href={href} {...props}>{children}</a>,
}));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries: mocks.invalidate }) }));
vi.mock("@workspace/api-client-react", () => ({
  getGetAdminReferenceReleaseReportsQueryKey: () => ["/admin/reference-release-reports"],
  useGetAdminReferenceReleaseReports: () => ({ data: mocks.reports, isLoading: false, isError: false, isFetching: false, refetch: vi.fn() }),
  useReviewReferenceReleaseReport: () => ({ mutate: mocks.review, isPending: false }),
}));

import { ReferenceCatalogReports } from "./ReferenceCatalogReports";

const report = {
  id: "report-1",
  itemId: "2026-pin-release",
  category: "pins" as const,
  itemName: "Park Celebration Pin",
  issueType: "release-date" as const,
  details: "The source shows a different day.",
  status: "pending" as const,
  evidence: {
    id: "2026-pin-release",
    category: "pins" as const,
    name: "Park Celebration Pin",
    year: 2026,
    resorts: ["Walt Disney World"],
    location: "Main Street",
    releaseDate: "2026-04-17",
    releaseStatus: "available",
    reportedOn: "2026-04-17",
    listingEvidence: false,
    price: null,
    notes: "Available at the park.",
    imageUrl: "",
    imageCredit: "",
    sourceUrl: "https://example.com/release",
    sourceTitle: "Original park source",
    availability: null,
    additionalSources: [],
    additionalImages: [],
  },
  reviewNote: "",
  createdAt: "2026-04-17T12:00:00.000Z",
  reviewedAt: null,
};

afterEach(() => {
  cleanup();
  mocks.reports = [];
  mocks.review.mockReset();
  mocks.invalidate.mockReset();
});

it("shows the release link and saved source evidence in the private owner queue", () => {
  mocks.reports = [report];
  render(<ReferenceCatalogReports ownerId="owner-1" />);
  expect(screen.getByTestId("link-release-report-item-report-1").getAttribute("href")).toBe("/catalog/pins/2026-pin-release");
  fireEvent.click(screen.getByText("Saved source evidence"));
  expect(screen.getByTestId("link-release-report-source-report-1").getAttribute("href")).toBe("https://example.com/release");
  expect(screen.getByText("Available at the park.")).toBeTruthy();
});

it("lets the owner resolve a report without a catalog edit action", () => {
  mocks.reports = [report];
  render(<ReferenceCatalogReports ownerId="owner-1" />);
  fireEvent.change(screen.getByLabelText("Owner review note (optional)"), { target: { value: "Verified and corrected." } });
  fireEvent.click(screen.getByTestId("button-resolve-release-report-report-1"));
  expect(mocks.review.mock.calls[0][0]).toEqual({
    id: "report-1",
    data: { status: "resolved", reviewNote: "Verified and corrected." },
  });
});
