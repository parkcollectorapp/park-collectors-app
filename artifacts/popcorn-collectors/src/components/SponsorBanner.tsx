import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, Megaphone } from "lucide-react";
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

export function SponsorBanner() {
  const query = useQuery({ queryKey, queryFn: loadBanner, staleTime: 0, retry: 1 });
  const [reducedMotion] = useState(() => typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [paused, setPaused] = useState(reducedMotion);
  const videoRef = useRef<HTMLVideoElement>(null);
  const banner = query.data;
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (paused) video.pause();
    else void video.play()?.catch(() => setPaused(true));
  }, [paused, banner?.videoUrl]);
  if (query.isLoading || query.isError || !banner?.active) return null;
  if (banner.videoUrl) {
    return (
      <aside className="sponsor-banner sponsor-banner-player" aria-label="Sponsored">
        <div className="sponsor-player-frame">
          <a
            className="sponsor-player-link"
            href={banner.linkUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Sponsored: ${banner.headline}. ${banner.linkLabel}.`}
          >
            <video
              ref={videoRef}
              src={banner.videoUrl}
              autoPlay={!paused}
              muted
              loop
              playsInline
              preload="metadata"
              poster={banner.imageUrl}
              aria-hidden="true"
            />
          </a>
          <button
            className="sponsor-video-toggle"
            type="button"
            aria-label={paused ? "Play ad" : "Pause ad"}
            onClick={() => setPaused(!paused)}
          >
            {paused ? "Play ad" : "Pause ad"}
          </button>
        </div>
      </aside>
    );
  }
  return (
    <aside className="sponsor-banner sponsor-banner-animated" aria-label="Sponsored">
      <span className="sponsor-banner-shimmer" aria-hidden="true" />
      {banner.imageUrl && <img className="sponsor-banner-logo" src={banner.imageUrl} alt="" />}
      <div className="sponsor-banner-copy">
        <span className="sponsor-label"><Megaphone size={13} aria-hidden="true" /> Sponsored</span>
        <strong>{banner.headline}</strong>
        {banner.message && <span>{banner.message}</span>}
      </div>
      <a className="sponsor-banner-link" href={banner.linkUrl} target="_blank" rel="noopener noreferrer">
        {banner.linkLabel || "Learn more"} <ArrowUpRight size={14} aria-hidden="true" />
      </a>
    </aside>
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
