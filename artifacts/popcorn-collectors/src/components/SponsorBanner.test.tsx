import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { OwnerSponsorBannerEditor, SponsorBanner, type SponsorBannerData } from "./SponsorBanner";

const initialBanner: SponsorBannerData = {
  headline: "Local pin trading event",
  message: "Meet collectors this weekend.",
  imageUrl: "",
  linkUrl: "https://example.com/event",
  linkLabel: "See details",
  active: true,
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function setup(ui: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe("sponsor banner", () => {
  it("shows an active owner-managed ad above the header with a safe external link", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(initialBanner), {
      status: 200, headers: { "Content-Type": "application/json" },
    })));
    setup(<SponsorBanner />);
    const banner = await screen.findByRole("complementary", { name: "Sponsored" });
    expect(banner.textContent).toContain("Local pin trading event");
    const link = screen.getByRole("link", { name: "See details" });
    expect(link.getAttribute("href")).toBe("https://example.com/event");
    expect(link.getAttribute("rel")).toContain("noopener");
  });

  it("lets the owner turn the banner off and saves without exposing controls publicly", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(initialBanner), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ...initialBanner, active: false }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    setup(<OwnerSponsorBannerEditor />);
    const toggle = await screen.findByRole("checkbox", { name: /show sponsor banner/i });
    fireEvent.click(toggle);
    fireEvent.click(screen.getByRole("button", { name: "Save sponsor banner" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    const [, saveRequest] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(saveRequest.method).toBe("PUT");
    expect(JSON.parse(String(saveRequest.body)).active).toBe(false);
    expect((await screen.findByRole("status")).textContent).toContain("Sponsor banner saved.");
  });
});
