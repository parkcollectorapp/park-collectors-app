import { useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Camera, Check, LoaderCircle, X } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import {
  identifyCatalogPhoto,
  getGetBucketsQueryKey,
  getGetMyReferenceCollectionQueryKey,
  getGetMyShelfQueryKey,
  useGetMyReferenceCollection,
  useGetMyShelf,
  useSetReferenceCollectionItem,
  useSubmitCatalogDiscovery,
  useUpdateBucketState,
  type CatalogPhotoIdentification,
  type CatalogPhotoMatch,
  type CatalogWebResult,
} from "@workspace/api-client-react";
import "./catalog-photo-finder.css";

const MAX_FILE_BYTES = 20 * 1024 * 1024;
const MAX_OUTPUT_BYTES = 1_000_000;
const MAX_EDGE = 1280;

async function jpegDataUrl(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("Choose an image file.");
  if (file.size > MAX_FILE_BYTES) throw new Error("Choose a photo smaller than 20 MB.");

  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("This browser could not prepare the photo.");
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

    for (const quality of [0.82, 0.72, 0.62, 0.52]) {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
      if (!blob) continue;
      if (blob.size > MAX_OUTPUT_BYTES) continue;
      return await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error("The photo could not be read."));
        reader.onload = () => typeof reader.result === "string"
          ? resolve(reader.result)
          : reject(new Error("The photo could not be read."));
        reader.readAsDataURL(blob);
      });
    }
    throw new Error("This photo is too large to match. Try a smaller or more tightly cropped photo.");
  } finally {
    bitmap.close();
  }
}

function candidateKey(match: CatalogPhotoMatch) {
  return `${match.kind}:${match.category}:${match.id}`;
}

export function CatalogPhotoFinder({ category }: { category: CatalogPhotoMatch["category"] }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [identifying, setIdentifying] = useState(false);
  const [results, setResults] = useState<CatalogPhotoIdentification | null>(null);
  const [photoError, setPhotoError] = useState("");
  const [addingKey, setAddingKey] = useState("");
  const [addedKey, setAddedKey] = useState("");
  const [addError, setAddError] = useState("");
  const [selectedSource, setSelectedSource] = useState<CatalogWebResult | null>(null);
  const discoveryForm = useForm({ defaultValues: { name: "", year: "", park: "" } });
  const [discoveryMessage, setDiscoveryMessage] = useState("");
  const [discoveryError, setDiscoveryError] = useState("");
  const addBucket = useUpdateBucketState();
  const addReference = useSetReferenceCollectionItem();
  const submitDiscovery = useSubmitCatalogDiscovery();
  const { data: shelf } = useGetMyShelf();
  const { data: referenceCollection } = useGetMyReferenceCollection();
  const queryClient = useQueryClient();

  const close = () => {
    if (preparing || identifying || addingKey || submitDiscovery.isPending) return;
    setOpen(false);
    setPhotoError("");
    setAddError("");
    setResults(null);
    setSelectedSource(null);
    setDiscoveryMessage("");
    setDiscoveryError("");
  };

  const scanFile = async (file?: File) => {
    setPhotoError("");
    setAddError("");
    setAddedKey("");
    setResults(null);
    setSelectedSource(null);
    setDiscoveryMessage("");
    setDiscoveryError("");
    if (!file) return;
    setPreparing(true);
    try {
      const imageData = await jpegDataUrl(file);
      setPreparing(false);
      setIdentifying(true);
      setResults(await identifyCatalogPhoto({ imageData, contentType: "image/jpeg", category }));
    } catch (error) {
      setPhotoError(error instanceof Error ? error.message : "The photo could not be prepared.");
    } finally {
      setPreparing(false);
      setIdentifying(false);
    }
  };

  const submitForReview = (values: { name: string; year: string; park: string }) => {
    if (!selectedSource || !values.name.trim() || !values.park.trim()) {
      setDiscoveryError("Enter the item name and the park where it was sold.");
      return;
    }
    const year = values.year.trim() ? Number(values.year) : undefined;
    if (category === "buckets" && (!year || !Number.isInteger(year))) {
      setDiscoveryError("Enter the bucket’s release year so the owner can review it.");
      return;
    }
    setDiscoveryError("");
    submitDiscovery.mutate({ data: {
        category,
        itemName: values.name.trim(),
        ...(year ? { year } : {}),
        park: values.park.trim(),
        sourceTitle: selectedSource.title,
        sourceUrl: selectedSource.url,
        sourceSnippet: selectedSource.snippet,
        visualDescription: results?.internetSearch?.description ?? "",
      } }, {
      onSuccess: () => {
        setDiscoveryMessage("Sent for owner review. If approved, it will be added to the shared catalog and your collection.");
        setSelectedSource(null);
      },
      onError: (error) => {
        const data = (error as { data?: { error?: unknown } })?.data;
        setDiscoveryError(typeof data?.error === "string" ? data.error : "Could not submit this item for review. Please try again.");
      },
    });
  };

  const addToCollection = (match: CatalogPhotoMatch) => {
    const key = candidateKey(match);
    setAddingKey(key);
    setAddError("");
    const finish = () => {
      setAddedKey(key);
      setAddingKey("");
      void queryClient.invalidateQueries({ queryKey: getGetMyShelfQueryKey() });
      void queryClient.invalidateQueries({ queryKey: getGetBucketsQueryKey() });
      void queryClient.invalidateQueries({ queryKey: getGetMyReferenceCollectionQueryKey() });
    };
    const fail = () => {
      setAddError(`Could not add ${match.name}. Please try again.`);
      setAddingKey("");
    };
    if (match.kind === "bucket") {
      addBucket.mutate({ id: match.id, data: { owned: true } }, { onSuccess: finish, onError: fail });
    } else {
      addReference.mutate({ itemId: match.id, data: { owned: true } }, { onSuccess: finish, onError: fail });
    }
  };

  const alreadyOwned = (match: CatalogPhotoMatch) => match.kind === "bucket"
    ? Boolean(shelf?.owned.some((item) => item.id === match.id))
    : Boolean(referenceCollection?.some((item) => item.itemId === match.id && item.owned));

  return <>
    <button type="button" className="rc-tab photo-finder-trigger" onClick={() => setOpen(true)} data-testid="button-identify-photo">
      <Camera size={16} aria-hidden="true" /> Identify from photo
    </button>
    {open && <div className="photo-finder-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) close();
    }}>
      <section className="photo-finder-dialog surface" role="dialog" aria-modal="true" aria-labelledby="photo-finder-title" data-testid="dialog-photo-finder">
        <div className="photo-finder-header">
          <div><div className="eyebrow">CATALOG PHOTO MATCH</div><h2 id="photo-finder-title" className="story">Find your collectible</h2></div>
          <button type="button" className="icon-only" onClick={close} aria-label="Close photo matching" data-testid="button-close-photo-finder"><X /></button>
        </div>
        <p className="photo-finder-intro">Take or choose a clear photo of one item. We’ll compare it with the {category === "buckets" ? "popcorn bucket" : category} catalog and suggest matches for you to review.</p>
        <p className="photo-finder-privacy">The photo is sent to AI for matching and is not stored by the app. If there is no match, only a short text description is sent to web search. Avoid including faces or private information.</p>
        <input ref={inputRef} className="photo-finder-file" type="file" accept="image/*" capture="environment" aria-label="Take or choose an item photo" data-testid="input-identify-photo" onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          void scanFile(file);
        }} />
        <button type="button" className="button-gold photo-finder-submit" data-testid="button-choose-photo" onClick={() => inputRef.current?.click()} disabled={preparing || identifying || Boolean(addingKey) || submitDiscovery.isPending}>
          {preparing || identifying ? <><LoaderCircle className="photo-finder-spinner" size={17} /> Matching photo…</> : <><Camera size={17} /> Take or choose a photo</>}
        </button>
        {(preparing || identifying) && <p role="status" className="photo-finder-status">Preparing and matching your photo. It is not added until you choose a result.</p>}
        {photoError && <p className="form-error" role="alert">{photoError}</p>}
        {results && <div className="photo-finder-results" aria-live="polite">
          <p className="photo-finder-message">{results.message}</p>
          {results.matches.map((match, index) => {
            const key = candidateKey(match);
            const owned = alreadyOwned(match);
            return <article className="photo-finder-match surface" key={key} data-testid={`photo-match-${index}`}>
              {match.imageUrl ? <img src={match.imageUrl} alt="" loading="lazy" /> : <div className="photo-finder-image-placeholder"><Camera size={21} /></div>}
              <div className="photo-finder-match-copy">
                <span className="photo-finder-rank">{index === 0 ? "Top suggestion" : "Other possibility"} · {match.category}</span>
                <strong>{match.name}</strong>
                <span>{[match.year, match.context].filter(Boolean).join(" · ")}</span>
                {match.reason && <small>{match.reason}</small>}
              </div>
              <button type="button" className="button-quiet photo-finder-add" disabled={owned || addedKey === key || Boolean(addingKey)} onClick={() => addToCollection(match)}>
                {owned || addedKey === key ? <><Check size={15} /> Added</> : addingKey === key ? "Adding…" : "Add"}
              </button>
            </article>;
          })}
          {results.internetSearch && results.matches.length === 0 && <>
            <section className="photo-finder-web-results" aria-label="Web search results">
              <div className="photo-finder-web-heading">
                <strong>Web results for a possible match</strong>
                {results.internetSearch.description && <p>{results.internetSearch.description}</p>}
              </div>
              {results.internetSearch.results.map((result, index) => (
                <article className="photo-finder-web-result surface" key={`${result.url}-${index}`} data-testid={`web-result-${index}`}>
                  <div>
                    <a href={result.url} target="_blank" rel="noopener noreferrer" data-testid={`link-web-result-${index}`}>{result.title}</a>
                    {result.snippet && <p>{result.snippet}</p>}
                  </div>
                  <button type="button" className="button-quiet" data-testid={`button-select-web-result-${index}`} disabled={submitDiscovery.isPending} onClick={() => {
                    setSelectedSource(result);
                    discoveryForm.setValue("name", result.title.slice(0, 180));
                    setDiscoveryError("");
                  }}>Submit for review</button>
                </article>
              ))}
              <p className="photo-finder-footnote">Check that the source confirms the item was sold at a named park. Retailer-only products are not added to this catalog.</p>
              {selectedSource && <Form {...discoveryForm}><form className="photo-finder-discovery-form" onSubmit={discoveryForm.handleSubmit(submitForReview)} data-testid="form-catalog-discovery">
                <h3 className="story">Submit this item for owner approval</h3>
                <FormField control={discoveryForm.control} name="name" render={({ field }) => <FormItem><FormLabel>Item name</FormLabel><FormControl><input {...field} required minLength={2} maxLength={180} data-testid="input-discovery-name" /></FormControl><FormMessage /></FormItem>} />
                <FormField control={discoveryForm.control} name="park" render={({ field }) => <FormItem><FormLabel>Park or resort where it was sold</FormLabel><FormControl><input {...field} required minLength={2} maxLength={140} placeholder="Example: Magic Kingdom" data-testid="input-discovery-park" /></FormControl><FormMessage /></FormItem>} />
                <FormField control={discoveryForm.control} name="year" render={({ field }) => <FormItem><FormLabel>Release year{category === "buckets" && <span aria-hidden="true"> *</span>}</FormLabel><FormControl><input {...field} aria-label="Release year" type="number" min={1900} max={2100} required={category === "buckets"} placeholder="If known" data-testid="input-discovery-year" /></FormControl><FormMessage /></FormItem>} />
                <p className="photo-finder-source-selected">Source: <a href={selectedSource.url} target="_blank" rel="noopener noreferrer" data-testid="link-selected-discovery-source">{selectedSource.title}</a></p>
                <button type="submit" className="button-gold" data-testid="button-send-discovery" disabled={submitDiscovery.isPending}>{submitDiscovery.isPending ? "Sending…" : "Send for owner review"}</button>
              </form></Form>}
            </section>
          </>}
          {discoveryMessage && <p className="photo-finder-success" role="status">{discoveryMessage}</p>}
          {discoveryError && <p className="form-error" role="alert">{discoveryError}</p>}
          {addError && <p className="form-error" role="alert">{addError}</p>}
          {results.matches.length > 0 && <p className="photo-finder-footnote">AI suggestions may be wrong. Confirm the name and picture before adding.</p>}
        </div>}
        <div className="photo-finder-footer"><button type="button" className="text-button" onClick={close}>Close</button></div>
      </section>
    </div>}
  </>;
}
