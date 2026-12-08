import { useState } from "react";
import { useForm } from "react-hook-form";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { ExternalLink, RotateCw, ShieldCheck } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetAdminCatalogDiscoveriesQueryKey,
  getGetBucketsQueryKey,
  getGetMyReferenceCollectionQueryKey,
  getGetReferenceCatalogAdditionsQueryKey,
  useGetAdminCatalogDiscoveries,
  useReviewCatalogDiscovery,
  type CatalogDiscoverySubmission,
} from "@workspace/api-client-react";
import "./catalog-discovery-review.css";

const LABELS: Record<CatalogDiscoverySubmission["category"], string> = {
  buckets: "Popcorn bucket",
  sippers: "Sipper",
  pins: "Pin",
  loungefly: "Loungefly",
  ears: "Ears or headband",
  medallions: "Medallion",
  "ice-cream-buckets": "Ice Cream Bucket",
};

function ReviewCard({ item }: { item: CatalogDiscoverySubmission }) {
  const form = useForm({ defaultValues: { name: item.itemName, year: item.year?.toString() ?? "", park: item.park, notes: "", reviewNote: "" } });
  const [error, setError] = useState("");
  const review = useReviewCatalogDiscovery();
  const qc = useQueryClient();

  const decide = (status: "approved" | "rejected") => {
    const { name, year, park, notes, reviewNote } = form.getValues();
    setError("");
    const parsedYear = year.trim() ? Number(year) : null;
    if (status === "approved" && (name.trim().length < 2 || park.trim().length < 2 ||
        (item.category === "buckets" && (!parsedYear || !Number.isInteger(parsedYear))))) {
      setError(item.category === "buckets"
        ? "Add the item name, named park, and release year before approval."
        : "Add the item name and named park before approval.");
      return;
    }
    review.mutate({
      id: item.id,
      data: {
        status,
        ...(status === "approved" ? {
          itemName: name.trim(),
          year: parsedYear,
          park: park.trim(),
          notes: notes.trim(),
        } : { reviewNote: reviewNote.trim() }),
      },
    }, {
      onSuccess: () => {
        void qc.invalidateQueries({ queryKey: getGetAdminCatalogDiscoveriesQueryKey() });
        void qc.invalidateQueries({ queryKey: getGetReferenceCatalogAdditionsQueryKey() });
        void qc.invalidateQueries({ queryKey: getGetBucketsQueryKey() });
        void qc.invalidateQueries({ queryKey: getGetMyReferenceCollectionQueryKey() });
      },
      onError: cause => {
        const data = (cause as { data?: { error?: unknown } })?.data;
        setError(typeof data?.error === "string" ? data.error : "Could not save this review. Please try again.");
      },
    });
  };

  return <article className="catalog-discovery-card surface" data-testid={`card-catalog-discovery-${item.id}`}>
    <div className="catalog-discovery-top">
      <span className="eyebrow">{LABELS[item.category]} · OWNER REVIEW</span>
      <time>{new Date(item.createdAt).toLocaleDateString()}</time>
    </div>
    <h3 className="story">{item.itemName}</h3>
    <p className="catalog-discovery-description">{item.visualDescription || "No photo description was supplied."}</p>
    {item.sourceSnippet && <blockquote>{item.sourceSnippet}</blockquote>}
    <a className="catalog-discovery-source" href={item.sourceUrl} target="_blank" rel="noopener noreferrer" data-testid={`link-review-source-${item.id}`}>
      {item.sourceTitle} <ExternalLink size={13} aria-hidden="true" />
    </a>
    <Form {...form}><form onSubmit={form.handleSubmit(() => decide("approved"))} data-testid={`form-review-discovery-${item.id}`}>
      <div className="catalog-discovery-fields">
        <FormField control={form.control} name="name" render={({ field }) => <FormItem><FormLabel>Catalog item name</FormLabel><FormControl><input {...field} maxLength={180} data-testid={`input-review-name-${item.id}`} /></FormControl><FormMessage /></FormItem>} />
        <FormField control={form.control} name="park" render={({ field }) => <FormItem><FormLabel>Park where sold</FormLabel><FormControl><input {...field} maxLength={140} data-testid={`input-review-park-${item.id}`} /></FormControl><FormMessage /></FormItem>} />
        <FormField control={form.control} name="year" render={({ field }) => <FormItem><FormLabel>Release year</FormLabel><FormControl><input {...field} type="number" min={1900} max={2100} placeholder="Unknown" data-testid={`input-review-year-${item.id}`} /></FormControl><FormMessage /></FormItem>} />
        <FormField control={form.control} name="notes" render={({ field }) => <FormItem className="catalog-discovery-notes"><FormLabel>Owner catalog notes</FormLabel><FormControl><textarea {...field} maxLength={1000} rows={2} placeholder="Optional verified details" data-testid={`input-review-notes-${item.id}`} /></FormControl><FormMessage /></FormItem>} />
      </div>
    <p className="catalog-discovery-policy"><ShieldCheck size={15} /> Approving publishes a catalog entry and adds it to the submitting collector’s list. Confirm the source supports availability at the named park; do not use retailer-only listings.</p>
    <FormField control={form.control} name="reviewNote" render={({ field }) => <FormItem className="catalog-discovery-reject-note"><FormLabel>Decline note, if declining</FormLabel><FormControl><textarea {...field} maxLength={500} rows={2} placeholder="Optional explanation" data-testid={`input-review-decline-${item.id}`} /></FormControl><FormMessage /></FormItem>} />
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="catalog-discovery-actions">
      <button type="submit" className="button-gold" data-testid={`button-approve-discovery-${item.id}`} disabled={review.isPending}>
        {review.isPending ? "Saving…" : "Approve and add"}
      </button>
      <button type="button" className="button-quiet" data-testid={`button-decline-discovery-${item.id}`} disabled={review.isPending} onClick={() => decide("rejected")}>
        {review.isPending ? "Saving…" : "Decline"}
      </button>
    </div>
    </form></Form>
  </article>;
}

export function CatalogDiscoveryReview() {
  const { data, isLoading, isError, refetch, isFetching } = useGetAdminCatalogDiscoveries({
    query: { queryKey: getGetAdminCatalogDiscoveriesQueryKey(), refetchInterval: 60_000, refetchIntervalInBackground: false },
  });
  return <section className="catalog-discovery-review" aria-labelledby="catalog-discovery-title">
    <div className="catalog-discovery-heading">
      <div><span className="eyebrow">MEMBER PHOTO SEARCH</span><h2 className="story" id="catalog-discovery-title">Catalog suggestions for review</h2>
        <p>Web-found items stay private until you approve them.</p></div>
      <button className="button-quiet" type="button" disabled={isFetching} onClick={() => void refetch()} aria-label="Refresh catalog suggestions" data-testid="button-refresh-discoveries">
        <RotateCw size={15} /> Refresh
      </button>
    </div>
    {isLoading ? <p role="status">Loading catalog suggestions…</p>
      : isError ? <p role="alert">Catalog suggestions could not be loaded. <button type="button" className="text-button" onClick={() => void refetch()}>Try again</button></p>
        : data?.length ? <div className="catalog-discovery-list">{data.map(item => <ReviewCard key={item.id} item={item} />)}</div>
          : <p className="catalog-discovery-empty">No catalog suggestions are waiting for review.</p>}
  </section>;
}
