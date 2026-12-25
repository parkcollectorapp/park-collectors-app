import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OwnerReferrals } from "./OwnerReferrals";

vi.mock("@workspace/api-client-react", () => ({
  getGetAdminReferralsQueryKey: () => ["/collectors/admin/referrals"],
  useGetAdminReferrals: () => ({
    data: [{
      referrerId: "member-a",
      referrerName: "Alex Collector",
      code: "ALEX-4K7Q",
      referralCount: 1,
      referrals: [{ name: "New Member", joinedAt: "2026-12-24T00:00:00.000Z" }],
    }],
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
}));

afterEach(cleanup);

describe("OwnerReferrals", () => {
  it("shows referrers, referral codes and joined members", () => {
    render(<OwnerReferrals />);
    expect(screen.getByText("Alex Collector")).toBeTruthy();
    expect(screen.getByText("ALEX-4K7Q")).toBeTruthy();
    expect(screen.getByText("1 referral")).toBeTruthy();
    expect(screen.getByText("New Member")).toBeTruthy();
  });
});
