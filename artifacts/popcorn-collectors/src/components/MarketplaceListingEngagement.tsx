import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Eye, Heart } from "lucide-react";
import {
  getGetListingsQueryKey,
  getGetPublicMarketplaceListingsQueryKey,
  useRecordMarketplaceListingView,
  useSetMarketplaceListingFavorite,
} from "@workspace/api-client-react";
import { Link } from "wouter";

export function MarketplaceListingEngagement({
  listingId,
  viewCount = 0,
  isFavorited = false,
  signedIn,
  canFavorite = true,
}: {
  listingId: string;
  viewCount?: number;
  isFavorited?: boolean;
  signedIn: boolean;
  canFavorite?: boolean;
}) {
  const marker = useRef<HTMLSpanElement>(null);
  const observed = useRef(false);
  const [views, setViews] = useState(viewCount);
  const [saved, setSaved] = useState(isFavorited);
  const [saveError, setSaveError] = useState("");
  const queryClient = useQueryClient();
  const recordView = useRecordMarketplaceListingView();
  const setFavorite = useSetMarketplaceListingFavorite();

  useEffect(() => setViews(viewCount), [viewCount]);
  useEffect(() => setSaved(isFavorited), [isFavorited]);

  useEffect(() => {
    const node = marker.current;
    if (!node || observed.current) return;
    const record = () => {
      if (observed.current) return;
      observed.current = true;
      recordView.mutate({ id: listingId }, {
        onSuccess: result => setViews(result.viewCount),
      });
    };
    if (typeof IntersectionObserver === "undefined") {
      record();
      return;
    }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        record();
        observer.disconnect();
      }
    }, { threshold: 0.1 });
    observer.observe(node);
    return () => observer.disconnect();
  }, [listingId]);

  const toggleFavorite = () => {
    const next = !saved;
    setSaveError("");
    setFavorite.mutate({ id: listingId, data: { favorited: next } }, {
      onSuccess: result => {
        setSaved(result.isFavorited);
        void queryClient.invalidateQueries({ queryKey: getGetListingsQueryKey() });
        void queryClient.invalidateQueries({ queryKey: getGetPublicMarketplaceListingsQueryKey() });
      },
      onError: () => setSaveError("Could not update saved listings. Please try again."),
    });
  };

  return <div className="listing-engagement" aria-label="Listing activity">
    <span ref={marker} className="listing-view-marker" aria-hidden="true" />
    <span className="listing-view-count" data-testid={`text-listing-views-${listingId}`} aria-label={`${views} views`}>
      <Eye size={14} aria-hidden="true" /> {views} {views === 1 ? "view" : "views"}
    </span>
    {canFavorite && (signedIn
      ? <button
          className={`listing-favorite ${saved ? "is-saved" : ""}`}
          type="button"
          data-testid={`button-favorite-listing-${listingId}`}
          aria-pressed={saved}
          aria-label={saved ? "Remove from saved listings" : "Save listing"}
          disabled={setFavorite.isPending}
          onClick={toggleFavorite}
        ><Heart size={15} fill={saved ? "currentColor" : "none"} aria-hidden="true" />{saved ? "Saved" : "Save"}</button>
      : <Link className="listing-favorite" href="/sign-in" data-testid={`link-save-listing-${listingId}`}><Heart size={15} aria-hidden="true" />Sign in to save</Link>)}
    {saveError && <span role="alert" className="listing-favorite-error">{saveError}</span>}
  </div>;
}
