import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, ArrowUpRight, BookOpen, Mail, Megaphone, Pause, Play, Share2 } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";

export type SponsorBannerData = {
  headline: string;
  message: string;
  imageUrl: string;
  videoUrl: string;
  linkUrl: string;
  linkLabel: string;
  active: boolean;
};

const queryKey = ["owner-sponsor-banner"];
const emptyBanner: SponsorBannerData = {
  headline: "",
  message: "",
  imageUrl: "",
  videoUrl: "",
  linkUrl: "",
  linkLabel: "Learn more",
  active: false,
};

const guideAmazonUrl =
  "https://www.amazon.com/dp/B0HFBJVRXC?lv=shuf&bestFormat=true&social_share=cm_sw_r_ffobk_cp_ud_dp_0MGSEKAXMRBTA6S4TX3D&channelId=704&ref_=cm_sw_r_ffobk_cp_ud_dp_0MGSEKAXMRBTA6S4TX3D&plpRedirect=mhFallback";
const appShareUrl = "https://buckets.herewegovacations.com/";
const suggestionEmailUrl = "mailto:herewegotravel23@gmail.com?subject=Park%20Collectors%20App%20Suggestion&body=I%20have%20a%20suggestion%20for%20The%20Park%20Collectors%20App%3A%0A%0A";

function sponsorImageUrl(url: string): string {
  return url === "/sponsor/here-we-go-vacations.jpg"
    ? "/sponsor/here-we-go-vacations-transparent.png"
    : url;
}

async function loadBanner(): Promise<SponsorBannerData | null> {
  const response = await fetch("/api/collectors/sponsor-banner", { credentials: "include" });
  if (!response.ok) throw new Error("Sponsor banner could not be loaded.");
  return response.json();
}

async function saveBanner(banner: SponsorBannerData): Promise<SponsorBannerData> {
  const response = await fetch("/api/collectors/admin/sponsor-banner", {
    method: "PUT",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(banner),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new Error(result?.error || "Sponsor banner could not be saved.");
  return result;
}

export function SponsorBanner({ onActiveChange }: { onActiveChange?: (active: boolean) => void } = {}) {
  const query = useQuery({ queryKey, queryFn: loadBanner, staleTime: 0, retry: 1 });
  const [reducedMotion] = useState(() => typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [paused, setPaused] = useState(reducedMotion);
  const [rotationPaused, setRotationPaused] = useState(reducedMotion);
  const [activeAd, setActiveAd] = useState(0);
  const [shareNotice, setShareNotice] = useState("");
  const [manualShare, setManualShare] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const banner = query.data;
  useEffect(() => {
    onActiveChange?.(Boolean(banner?.active));
  }, [banner?.active, onActiveChange]);
  const guideAd: SponsorBannerData = {
    headline: "2025 Unofficial Popcorn Bucket Collectors Guide",
    message: "Walt Disney World Edition",
    imageUrl: "",
    videoUrl: "",
    linkUrl: guideAmazonUrl,
    linkLabel: "Shop on Amazon",
    active: true,
  };
  const welcomeAd: SponsorBannerData = {
    headline: "Welcome, new users!",
    message: "Help other collectors discover The Park Collectors App.",
    imageUrl: "",
    videoUrl: "",
    linkUrl: appShareUrl,
    linkLabel: "Share our app",
    active: true,
  };
  const suggestionAd: SponsorBannerData = {
    headline: "We’re always looking to improve.",
    message: "Your ideas help make the app better for collectors.",
    imageUrl: "",
    videoUrl: "",
    linkUrl: suggestionEmailUrl,
    linkLabel: "Send us your suggestions",
    active: true,
  };
  const ads = banner ? [banner, guideAd, welcomeAd, suggestionAd] : [];
  const currentAd = ads[activeAd] ?? banner;
  const shareApp = async () => {
    setShareNotice("");
    setManualShare(false);
    const nativeShare = (navigator as unknown as { share?: Navigator["share"] }).share;
    if (typeof nativeShare === "function") {
      try {
        await nativeShare.call(navigator, {
          title: "The Park Collectors App",
          text: "Join The Park Collectors App and share the fun of collecting park merchandise.",
          url: appShareUrl,
        });
        setShareNotice("Thanks for sharing The Park Collectors App!");
        return;
      } catch (error) {
        if (error && typeof error === "object" && "name" in error && error.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(appShareUrl);
      setShareNotice("App link copied. Send it to another collector!");
    } catch {
      setManualShare(true);
      setShareNotice("Copy this app link to share it.");
    }
  };
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (paused) video.pause();
    else void video.play()?.catch(() => setPaused(true));
  }, [paused, currentAd?.videoUrl]);
  useEffect(() => {
    setPaused(reducedMotion || rotationPaused);
  }, [activeAd, reducedMotion, rotationPaused]);
  useEffect(() => {
    if (rotationPaused || reducedMotion || ads.length < 2) return;
    const timer = window.setInterval(() => setActiveAd((current) => (current + 1) % ads.length), 10000);
    return () => window.clearInterval(timer);
  }, [ads.length, reducedMotion, rotationPaused]);
  if (query.isLoading || query.isError || !banner?.active) return null;
  if (currentAd) {
    return (
      <div className="sponsor-banner-slot">
      <aside className={`sponsor-banner sponsor-banner-full ${activeAd === 1 ? "sponsor-banner-guide" : ""}`} aria-label="Sponsored advertisements">
        {currentAd.videoUrl && (
          <video
            ref={videoRef}
            className="sponsor-banner-background-video"
            src={currentAd.videoUrl}
            autoPlay={!paused}
            muted
            loop
            playsInline
            preload="metadata"
            poster={sponsorImageUrl(currentAd.imageUrl)}
            aria-hidden="true"
          />
        )}
        <span className="sponsor-banner-shade" aria-hidden="true" />
        <div className="sponsor-banner-inner" data-testid={`sponsor-ad-slide-${["vacations", "guide", "welcome", "suggestions"][activeAd] ?? "vacations"}`}>
          {activeAd === 0 && currentAd.imageUrl ? (
            <img className="sponsor-banner-logo" src={sponsorImageUrl(currentAd.imageUrl)} alt="" />
          ) : activeAd === 2 ? (
            <div className="sponsor-share-mark" aria-hidden="true"><Share2 size={27} /></div>
          ) : activeAd === 3 ? (
            <div className="sponsor-share-mark" aria-hidden="true"><Mail size={27} /></div>
          ) : (
            <div className="sponsor-guide-cover" aria-hidden="true">
              <BookOpen size={24} />
              <strong>2025</strong>
              <span>BUCKET<br />COLLECTOR’S<br />GUIDE</span>
            </div>
          )}
          <div className="sponsor-banner-copy">
            <span className="sponsor-label"><Megaphone size={13} aria-hidden="true" /> Sponsored</span>
            <strong>{currentAd.headline}</strong>
            {currentAd.message && <span>{currentAd.message}</span>}
            {activeAd === 2 && shareNotice && <span role="status">{shareNotice}</span>}
            {activeAd === 2 && manualShare && <input className="sponsor-share-link-input" aria-label="App sharing link" readOnly value={appShareUrl} onFocus={event => event.currentTarget.select()} />}
          </div>
          {activeAd === 2
            ? <button type="button" className="sponsor-banner-link" onClick={() => void shareApp()} data-testid="button-share-app-ad">
                {currentAd.linkLabel} <Share2 size={14} aria-hidden="true" />
              </button>
            : <a className="sponsor-banner-link" href={currentAd.linkUrl} target={currentAd.linkUrl.startsWith("mailto:") ? undefined : "_blank"} rel={currentAd.linkUrl.startsWith("mailto:") ? undefined : "noopener noreferrer"}>
                {currentAd.linkLabel || "Learn more"} <ArrowUpRight size={14} aria-hidden="true" />
              </a>}
        </div>
        <div className="sponsor-ad-controls" aria-label="Advertisement controls">
          <button type="button" aria-label="Previous advertisement" data-testid="button-previous-ad" onClick={() => setActiveAd((activeAd + ads.length - 1) % ads.length)}>
            <ArrowLeft size={14} aria-hidden="true" />
          </button>
          <span aria-live="polite">{activeAd + 1} / {ads.length}</span>
          <button type="button" aria-label="Next advertisement" data-testid="button-next-ad" onClick={() => setActiveAd((activeAd + 1) % ads.length)}>
            <ArrowRight size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label={rotationPaused ? "Resume advertisement rotation" : "Pause advertisement rotation"}
            data-testid="button-toggle-ad-rotation"
            onClick={() => {
              const shouldPause = !rotationPaused;
              setRotationPaused(shouldPause);
              setPaused(shouldPause || reducedMotion);
            }}
          >
            {rotationPaused ? <Play size={13} aria-hidden="true" /> : <Pause size={13} aria-hidden="true" />}
          </button>
        </div>
      </aside>
      </div>
    );
  }
  return (
    <div className="sponsor-banner-slot">
    <aside className="sponsor-banner sponsor-banner-animated sponsor-banner-full" aria-label="Sponsored">
      <span className="sponsor-banner-shimmer" aria-hidden="true" />
      {banner.imageUrl && <img className="sponsor-banner-logo" src={sponsorImageUrl(banner.imageUrl)} alt="" />}
      <div className="sponsor-banner-copy">
        <span className="sponsor-label"><Megaphone size={13} aria-hidden="true" /> Sponsored</span>
        <strong>{banner.headline}</strong>
        {banner.message && <span>{banner.message}</span>}
      </div>
      <a className="sponsor-banner-link" href={banner.linkUrl} target="_blank" rel="noopener noreferrer">
        {banner.linkLabel || "Learn more"} <ArrowUpRight size={14} aria-hidden="true" />
      </a>
    </aside>
    </div>
  );
}

export function OwnerSponsorBannerEditor() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey, queryFn: loadBanner, retry: 1 });
  const [draft, setDraft] = useState<SponsorBannerData>(emptyBanner);
  const [initialized, setInitialized] = useState(false);
  const [error, setError] = useState("");
  const mutation = useMutation({
    mutationFn: saveBanner,
    onSuccess: async (saved) => {
      setDraft(saved);
      setError("");
      await queryClient.setQueryData(queryKey, saved);
    },
    onError: (saveError: Error) => setError(saveError.message),
  });

  useEffect(() => {
    if (!initialized && query.data !== undefined) {
      setDraft(query.data ?? emptyBanner);
      setInitialized(true);
    }
  }, [initialized, query.data]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    mutation.mutate(draft);
  }

  return (
    <section className="sponsor-editor surface" aria-labelledby="sponsor-editor-title" data-testid="section-sponsor-editor">
      <div className="sponsor-editor-heading">
        <span className="sponsor-editor-icon"><Megaphone size={19} aria-hidden="true" /></span>
        <div>
          <div className="eyebrow">HEADER SPONSOR</div>
          <h2 id="sponsor-editor-title" className="story">Sponsor banner</h2>
          <p>Manage a sponsor message shown above the app title. It stays hidden until you turn it on.</p>
        </div>
      </div>
      {query.isLoading ? <p role="status">Loading banner settings…</p> : query.isError ? (
        <div className="sponsor-editor-status" role="alert">
          Banner settings could not be loaded. <button type="button" className="button-quiet" onClick={() => void query.refetch()}>Try again</button>
        </div>
      ) : (
        <form className="sponsor-editor-form" onSubmit={submit}>
          <label>Headline<input className="input-night" maxLength={100} value={draft.headline} onChange={event => setDraft({ ...draft, headline: event.target.value })} /></label>
          <label>Message<textarea className="input-night" rows={2} maxLength={220} value={draft.message} onChange={event => setDraft({ ...draft, message: event.target.value })} /></label>
          <label>Image URL (optional)<input className="input-night" type="text" placeholder="/sponsor/your-logo.jpg or https://…" value={draft.imageUrl} onChange={event => setDraft({ ...draft, imageUrl: event.target.value })} /></label>
          <label>Destination URL<input className="input-night" type="url" placeholder="https://…" value={draft.linkUrl} onChange={event => setDraft({ ...draft, linkUrl: event.target.value })} /></label>
          <label>Button label<input className="input-night" maxLength={40} value={draft.linkLabel} onChange={event => setDraft({ ...draft, linkLabel: event.target.value })} /></label>
          <label className="sponsor-editor-toggle">
            <input type="checkbox" checked={draft.active} onChange={event => setDraft({ ...draft, active: event.target.checked })} />
            <span><strong>Show sponsor banner</strong><small>Turning this off hides it from visitors without deleting the saved content.</small></span>
          </label>
          {error && <p className="form-error" role="alert">{error}</p>}
          {mutation.isSuccess && <p className="success-message" role="status">Sponsor banner saved.</p>}
          <button className="button-gold" type="submit" disabled={mutation.isPending || query.isLoading}>
            {mutation.isPending ? "Saving…" : "Save sponsor banner"}
          </button>
        </form>
      )}
    </section>
  );
}
