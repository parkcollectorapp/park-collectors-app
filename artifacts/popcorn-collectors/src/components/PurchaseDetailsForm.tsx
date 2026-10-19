import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { LockKeyhole } from 'lucide-react';
import {
  getGetMyShelfQueryKey, useUpdateBucketState,
  type Bucket, type Shelf,
} from '@workspace/api-client-react';

function fieldsFor(bucket: Bucket) {
  return {
    price: bucket.purchasePrice == null ? '' : String(bucket.purchasePrice),
    location: bucket.purchaseLocation ?? '',
    memory: bucket.memory ?? '',
  };
}

export function PurchaseDetailsForm({ bucket }: { bucket: Bucket }) {
  const [fields, setFields] = useState(() => fieldsFor(bucket));
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const dirty = useRef(false);
  const update = useUpdateBucketState();
  const qc = useQueryClient();

  useEffect(() => {
    if (!dirty.current) setFields(fieldsFor(bucket));
  }, [bucket.purchasePrice, bucket.purchaseLocation, bucket.memory]);

  const change = (field: keyof typeof fields, value: string) => {
    dirty.current = true;
    setSaved(false);
    setError('');
    setFields(current => ({ ...current, [field]: value }));
  };

  const save = (event: FormEvent) => {
    event.preventDefault();
    const purchasePrice = fields.price.trim() ? Number(fields.price) : null;
    if (purchasePrice !== null && (!Number.isFinite(purchasePrice) ||
      purchasePrice < 0 || purchasePrice > 99999999.99)) {
      setError('Enter an amount between $0 and $99,999,999.99, or leave it blank.');
      return;
    }
    const data = {
      purchasePrice,
      purchaseLocation: fields.location.trim() || null,
      memory: fields.memory.trim() || null,
    };
    setError('');
    setSaved(false);
    update.mutate({ id: bucket.id, data }, {
      onSuccess: () => {
        dirty.current = false;
        qc.setQueryData<Shelf>(getGetMyShelfQueryKey(), current => current ? {
          ...current,
          owned: current.owned.map(item => item.id === bucket.id ? { ...item, ...data } : item),
        } : current);
        void qc.invalidateQueries({ queryKey: getGetMyShelfQueryKey() });
        setSaved(true);
      },
      onError: () => setError('Your purchase details could not be saved. Please try again.'),
    });
  };

  return <section className="purchase-details-panel surface" aria-label="My purchase details">
    <div className="eyebrow">MY COLLECTION · PRIVATE TO YOU</div>
    <h2 className="story">My purchase details</h2>
    <p className="collection-private-note"><LockKeyhole size={15} /> Only you can see what you paid, where you acquired this bucket, and your memory—even when you share your collection.</p>
    <form className="form-stack" onSubmit={save}>
      <fieldset className="purchase-details-fields" disabled={update.isPending}>
        <label>How much did you pay? (USD)
          <input className="input-night" type="number" min="0" max="99999999.99" step="0.01"
            value={fields.price} onChange={event => change('price', event.target.value)} placeholder="e.g. 35.00" />
        </label>
        <label>Where did you acquire it?
          <input className="input-night" maxLength={200} value={fields.location}
            onChange={event => change('location', event.target.value)} placeholder="Park, store, online seller, trade, or gift" />
        </label>
        <label>Your memory
          <textarea className="input-night" rows={4} maxLength={2000} value={fields.memory}
            onChange={event => change('memory', event.target.value)} placeholder="The story behind adding this bucket to your collection" />
        </label>
        {error && <p className="form-error" role="alert">{error}</p>}
        {saved && <p className="success-message" role="status">Your private purchase details have been saved.</p>}
        <button className="button-gold form-submit" type="submit">{update.isPending ? 'Saving…' : 'Save my purchase details'}</button>
      </fieldset>
    </form>
  </section>;
}
