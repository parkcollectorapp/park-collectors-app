import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemberReferrals } from "./MemberReferrals";

vi.mock("@workspace/api-client-react", () => ({
  getGetMyReferralsQueryKey: () => ["/collectors/me/referrals"],
  useGetMyReferrals: () => ({
    data: {
      code: "ALEX-4K7Q",
      shareLink: "https://buckets.herewegovacations.com/?ref=ALEX-4K7Q",
      referralCount: 1,
      referrals: [{ name: "New Member", joinedAt: "2026-12-24T00:00:00.000Z" }],
    },
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
}));

afterEach(cleanup);

describe("MemberReferrals", () => {
  it("shows the member's code, share link, count and referred member", () => {
    render(<MemberReferrals />);
    expect(screen.getByRole("heading", { name: "Referrals" })).toBeTruthy();
    expect(screen.getByText("ALEX-4K7Q")).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Your referral share link" })).toHaveProperty(
      "value",
      "https://buckets.herewegovacations.com/?ref=ALEX-4K7Q",
    );
    expect(screen.getByText("You've referred 1 member")).toBeTruthy();
    expect(screen.getByText("New Member")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Copy" })).toBeTruthy();
  });
});
