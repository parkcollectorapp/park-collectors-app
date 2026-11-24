import { useRef, useState } from "react";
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
  useUpdateBucketState,
  type CatalogPhotoIdentification,
  type CatalogPhotoMatch,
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
  const addBucket = useUpdateBucketState();
  const addReference = useSetReferenceCollectionItem();
  const { data: shelf } = useGetMyShelf();
  const { data: referenceCollection } = useGetMyReferenceCollection();
  const queryClient = useQueryClient();

  const close = () => {
    if (preparing || identifying || addingKey) return;
    setOpen(false);
    setPhotoError("");
    setAddError("");
    setResults(null);
  };

  const scanFile = async (file?: File) => {
    setPhotoError("");
    setAddError("");
    setAddedKey("");
    setResults(null);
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
          <button type="button" className="icon-only" onClick={close} aria-label="Close photo matching"><X /></button>
        </div>
        <p className="photo-finder-intro">Take or choose a clear photo of one item. We’ll compare it with the {category === "buckets" ? "popcorn bucket" : category} catalog and suggest matches for you to review.</p>
        <p className="photo-finder-privacy">The photo is sent to AI for matching and is not stored by the app. Avoid including faces or private information.</p>
        <input ref={inputRef} className="photo-finder-file" type="file" accept="image/*" capture="environment" aria-label="Take or choose an item photo" onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          void scanFile(file);
        }} />
        <button type="button" className="button-gold photo-finder-submit" onClick={() => inputRef.current?.click()} disabled={preparing || identifying || Boolean(addingKey)}>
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
          {addError && <p className="form-error" role="alert">{addError}</p>}
          <p className="photo-finder-footnote">AI suggestions may be wrong. Confirm the name and picture before adding.</p>
        </div>}
        <div className="photo-finder-footer"><button type="button" className="text-button" onClick={close}>Close</button></div>
      </section>
    </div>}
  </>;
}
