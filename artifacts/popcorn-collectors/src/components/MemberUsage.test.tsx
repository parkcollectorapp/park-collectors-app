import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useGetMemberUsageReport } from "@workspace/api-client-react";
import { MemberUsageReport, usageFeatureForPath } from "./MemberUsage";

vi.mock("@workspace/api-client-react", () => ({
  getGetMemberUsageReportQueryKey: (params: unknown) => ["/usage", params],
  getGetMyProfileQueryKey: () => ["/profile"],
  useGetMemberUsageReport: vi.fn(),
  useGetMyProfile: vi.fn(),
  startMemberActivitySession: vi.fn(),
  recordMemberActivityHeartbeat: vi.fn(),
  recordMemberFeatureVisit: vi.fn(),
}));

const report = {
  weeks: 4,
  startWeek: "2026-10-05",
  endWeek: "2026-10-26",
  members: [{
    memberId: "member-1",
    name: "Sample Collector",
    weeks: [{
      weekStart: "2026-10-26", signIns: 2, activeSeconds: 3600,
      features: [{ feature: "marketplace", visits: 3 }, { feature: "catalog", visits: 2 }],
    }],
  }],
  featureTotals: [{ feature: "marketplace", visits: 3 }, { feature: "catalog", visits: 2 }],
};

afterEach(() => cleanup());

describe("member usage", () => {
  it("maps app locations to broad feature categories without retaining path details", () => {
    expect(usageFeatureForPath("/")).toBe("other");
    expect(usageFeatureForPath("/catalog")).toBe("catalog");
    expect(usageFeatureForPath("/my-listings")).toBe("marketplace");
    expect(usageFeatureForPath("/leaderboard")).toBe("members");
    expect(usageFeatureForPath("/bucket/130")).toBe("bucket_details");
    expect(usageFeatureForPath("/messages/private-id")).toBe("messages");
    expect(usageFeatureForPath("/unknown/private-id")).toBe("other");
  });

  it("shows owner-only summaries and expands the weekly member breakdown", () => {
    vi.mocked(useGetMemberUsageReport).mockReturnValue({
      data: report, isLoading: false, isError: false, refetch: vi.fn(),
    } as never);
    render(<MemberUsageReport ownerId="owner-1" />);
    expect(screen.getByTestId("usage-total-time").textContent).toContain("1 hr");
    expect(screen.getByTestId("usage-total-logins").textContent).toBe("2");
    expect(screen.getByTestId("usage-feature-ranking").textContent).toContain("Marketplace");
    fireEvent.click(screen.getByRole("button", { name: "Weekly details" }));
    expect(screen.getByTestId("usage-week-member-1-2026-10-26").textContent).toContain("2 sign-ins");
    expect(screen.getByTestId("usage-week-member-1-2026-10-26").textContent).toContain("Catalog browsing");
  });
});
