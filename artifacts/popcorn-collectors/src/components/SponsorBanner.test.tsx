import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { OwnerSponsorBannerEditor, SponsorBanner, type SponsorBannerData } from "./SponsorBanner";

const initialBanner: SponsorBannerData = {
  headline: "Local pin trading event",
  message: "Meet collectors this weekend.",
  imageUrl: "",
  videoUrl: "",
  linkUrl: "https://example.com/event",
  linkLabel: "See details",
  active: true,
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function setup(ui: React.ReactNode) {
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe("sponsor banner", () => {
  it("shows an active owner-managed ad above the header with a safe external link", async () => {
    const onActiveChange = vi.fn();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(initialBanner), {
      status: 200, headers: { "Content-Type": "application/json" },
    })));
    setup(<SponsorBanner onActiveChange={onActiveChange} />);
    const banner = await screen.findByRole("complementary", { name: "Sponsored advertisements" });
    await waitFor(() => expect(onActiveChange).toHaveBeenLastCalledWith(true));
    expect(banner.textContent).toContain("Local pin trading event");
    const link = screen.getByRole("link", { name: "See details" });
    expect(link.getAttribute("href")).toBe("https://example.com/event");
    expect(link.getAttribute("rel")).toContain("noopener");
  });

  it("renders the Here We Go Vacations ad as a looping, clearly sponsored banner", async () => {
    const banner = {
      headline: "Disney World Vacations",
      message: "Plan your Walt Disney World vacation with Here We Go Vacations.",
      imageUrl: "/sponsor/here-we-go-vacations.jpg",
       videoUrl: "/api/storage/public-objects/sponsor-videos/here-we-go-vacations-background.mp4",
      linkUrl: "https://www.herewegovacations.com/disney-family-trips",
      linkLabel: "Explore Disney trips",
      active: true,
    };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(banner), {
      status: 200, headers: { "Content-Type": "application/json" },
    })));
    setup(<SponsorBanner />);
    const sponsored = await screen.findByRole("complementary", { name: "Sponsored advertisements" });
    expect(sponsored.classList.contains("sponsor-banner-full")).toBe(true);
    expect(sponsored.parentElement?.classList.contains("sponsor-banner-slot")).toBe(true);
    const video = sponsored.querySelector("video");
    expect(sponsored.querySelector(".sponsor-banner-logo")?.getAttribute("src"))
      .toBe("/sponsor/here-we-go-vacations-transparent.png");
    expect(video?.getAttribute("poster")).toBe("/sponsor/here-we-go-vacations-transparent.png");
    expect(video?.getAttribute("src")).toBe(banner.videoUrl);
    expect(video?.autoplay).toBe(true);
    expect(video?.muted).toBe(true);
    expect(video?.loop).toBe(true);
    expect(video?.playsInline).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Pause advertisement rotation" }));
    expect(screen.getByRole("button", { name: "Resume advertisement rotation" })).toBeDefined();
    expect(screen.getByRole("link", { name: "Explore Disney trips" }).getAttribute("href"))
      .toBe("https://www.herewegovacations.com/disney-family-trips");
  });

  it("lets collectors switch to the popcorn bucket guide ad", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      ...initialBanner,
      active: true,
      imageUrl: "/sponsor/here-we-go-vacations.jpg",
      videoUrl: "/api/storage/public-objects/sponsor-videos/here-we-go-vacations-background.mp4",
      linkUrl: "https://www.herewegovacations.com/disney-family-trips",
      linkLabel: "Explore Disney trips",
    }), { status: 200, headers: { "Content-Type": "application/json" } })));
    setup(<SponsorBanner />);
    await screen.findByRole("complementary", { name: "Sponsored advertisements" });
    fireEvent.click(screen.getByRole("button", { name: "Next advertisement" }));
    expect(screen.getByText("2025 Unofficial Popcorn Bucket Collectors Guide")).toBeDefined();
    expect(screen.getByText("Walt Disney World Edition")).toBeDefined();
    expect(screen.getByRole("link", { name: "Shop on Amazon" }).getAttribute("href"))
      .toBe("https://www.amazon.com/dp/B0HFBJVRXC?lv=shuf&bestFormat=true&social_share=cm_sw_r_ffobk_cp_ud_dp_0MGSEKAXMRBTA6S4TX3D&channelId=704&ref_=cm_sw_r_ffobk_cp_ud_dp_0MGSEKAXMRBTA6S4TX3D&plpRedirect=mhFallback");
  });

  it("shows the welcome ad as the third slide and shares the app link", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { share });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(initialBanner), {
      status: 200, headers: { "Content-Type": "application/json" },
    })));
    setup(<SponsorBanner />);
    await screen.findByRole("complementary", { name: "Sponsored advertisements" });
    fireEvent.click(screen.getByRole("button", { name: "Next advertisement" }));
    fireEvent.click(screen.getByRole("button", { name: "Next advertisement" }));
    expect(screen.getByTestId("sponsor-ad-slide-welcome").textContent).toContain("Welcome, new users!");
    expect(screen.getByText("Help other collectors discover The Park Collectors App.")).toBeDefined();
    fireEvent.click(screen.getByTestId("button-share-app-ad"));
    await waitFor(() => expect(share).toHaveBeenCalledWith({
      title: "The Park Collectors App",
      text: "Join The Park Collectors App and share the fun of collecting park merchandise.",
      url: "https://buckets.herewegovacations.com/",
    }));
  });

  it("copies the app link when native sharing is unavailable", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(initialBanner), {
      status: 200, headers: { "Content-Type": "application/json" },
    })));
    setup(<SponsorBanner />);
    await screen.findByRole("complementary", { name: "Sponsored advertisements" });
    fireEvent.click(screen.getByRole("button", { name: "Next advertisement" }));
    fireEvent.click(screen.getByRole("button", { name: "Next advertisement" }));
    fireEvent.click(screen.getByTestId("button-share-app-ad"));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("https://buckets.herewegovacations.com/"));
    expect(screen.getByRole("status").textContent).toContain("App link copied");
  });

  it("shows a fourth slide that opens a suggestion email", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(initialBanner), {
      status: 200, headers: { "Content-Type": "application/json" },
    })));
    setup(<SponsorBanner />);
    await screen.findByRole("complementary", { name: "Sponsored advertisements" });
    fireEvent.click(screen.getByRole("button", { name: "Next advertisement" }));
    fireEvent.click(screen.getByRole("button", { name: "Next advertisement" }));
    fireEvent.click(screen.getByRole("button", { name: "Next advertisement" }));
    expect(screen.getByTestId("sponsor-ad-slide-suggestions").textContent).toContain("We’re always looking to improve.");
    expect(screen.getByText("Your ideas help make the app better for collectors.")).toBeDefined();
    expect(screen.getByRole("link", { name: "Send us your suggestions" }).getAttribute("href"))
      .toBe("mailto:herewegotravel23@gmail.com?subject=Park%20Collectors%20App%20Suggestion&body=I%20have%20a%20suggestion%20for%20The%20Park%20Collectors%20App%3A%0A%0A");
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

  it("allows the owner to save a root-relative sponsor image URL", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(initialBanner), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ...initialBanner, imageUrl: "/sponsor/here-we-go-vacations.jpg" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    setup(<OwnerSponsorBannerEditor />);
    const imageField = await screen.findByLabelText("Image URL (optional)");
    fireEvent.change(imageField, { target: { value: "/sponsor/here-we-go-vacations.jpg" } });
    fireEvent.click(screen.getByRole("button", { name: "Save sponsor banner" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    const [, saveRequest] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(JSON.parse(String(saveRequest.body)).imageUrl).toBe("/sponsor/here-we-go-vacations.jpg");
  });

});
