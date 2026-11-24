import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  record: vi.fn(),
  favorite: vi.fn(),
  invalidate: vi.fn(),
}));

vi.mock("@workspace/api-client-react", () => ({
  getGetListingsQueryKey: () => ["/collectors/listings"],
  getGetPublicMarketplaceListingsQueryKey: () => ["/marketplace/listings"],
  useRecordMarketplaceListingView: () => ({ mutate: mocks.record }),
  useSetMarketplaceListingFavorite: () => ({ mutate: mocks.favorite, isPending: false }),
}));
vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: mocks.invalidate }),
}));

import { MarketplaceListingEngagement } from "./MarketplaceListingEngagement";

describe("MarketplaceListingEngagement", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => cleanup());

  it("records a listing impression and shows the returned unique view total", () => {
    mocks.record.mockImplementation((_input, options) => options.onSuccess({ viewCount: 8 }));
    render(<MarketplaceListingEngagement listingId="listing-12" viewCount={7} signedIn={false} />);
    expect(mocks.record).toHaveBeenCalledWith({ id: "listing-12" }, expect.any(Object));
    expect(screen.getByTestId("text-listing-views-listing-12").textContent).toContain("8 views");
  });

  it("saves a favorite and makes it available in the saved-listings view", () => {
    mocks.favorite.mockImplementation((_input, options) => options.onSuccess({ listingId: "listing-12", isFavorited: true }));
    render(<MarketplaceListingEngagement listingId="listing-12" signedIn />);
    fireEvent.click(screen.getByRole("button", { name: "Save listing" }));
    expect(mocks.favorite).toHaveBeenCalledWith({ id: "listing-12", data: { favorited: true } }, expect.any(Object));
    expect(screen.getByRole("button", { name: "Remove from saved listings" }).getAttribute("aria-pressed")).toBe("true");
    expect(mocks.invalidate).toHaveBeenCalledTimes(2);
  });

  it("offers guests a sign-in path rather than storing favorites anonymously", () => {
    render(<MarketplaceListingEngagement listingId="listing-12" signedIn={false} />);
    expect(screen.getByRole("link", { name: "Sign in to save" }).getAttribute("href")).toBe("/sign-in");
  });
});
