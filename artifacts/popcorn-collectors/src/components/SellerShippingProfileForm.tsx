import { useEffect, useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  getGetSellerShippingProfileQueryKey, useGetSellerShippingProfile, useSaveSellerShippingProfile,
} from '@workspace/api-client-react';
import type { SellerShippingProfileInput } from '@workspace/api-client-react';
import { apiFailure } from '@/components/CollectorProfileGate';

const DEFAULT_PARCEL = { weightOz: 64, length: 14, width: 12, height: 12 };
const EMPTY: SellerShippingProfileInput = {
  returnAddress: { name: '', line1: '', line2: '', city: '', state: '', postalCode: '', country: 'US' },
  parcel: DEFAULT_PARCEL,
};

export function SellerShippingProfileForm() {
  const qc = useQueryClient();
  const key = getGetSellerShippingProfileQueryKey();
  const { data, isLoading, isError, refetch } = useGetSellerShippingProfile({ query: { queryKey: key } });
  const save = useSaveSellerShippingProfile();
  const [form, setForm] = useState<SellerShippingProfileInput>(EMPTY);
  const [loaded, setLoaded] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!data || loaded) return;
    setForm({
      returnAddress: data.returnAddress ?? EMPTY.returnAddress,
      parcel: data.parcel,
    });
    setLoaded(true);
  }, [data, loaded]);

  const updateAddress = (field: keyof SellerShippingProfileInput['returnAddress'], value: string) =>
    setForm(current => ({ ...current, returnAddress: { ...current.returnAddress, [field]: value } }));
  const updateParcel = (field: keyof SellerShippingProfileInput['parcel'], value: string) =>
    setForm(current => ({ ...current, parcel: { ...current.parcel, [field]: Number(value) } }));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError('');
    setMessage('');
    save.mutate({ data: form }, {
      onSuccess: profile => {
        setForm({ returnAddress: profile.returnAddress ?? EMPTY.returnAddress, parcel: profile.parcel });
        qc.setQueryData(key, profile);
        setMessage('Shipping details saved. New paid orders can now receive an automatic label.');
      },
      onError: failure => setError(apiFailure(failure).data?.error ?? 'Shipping details could not be saved. Please try again.'),
    });
  };

  if (isLoading) return <section className="seller-shipping-profile"><p role="status">Loading private shipping details…</p></section>;
  if (isError && !loaded) return <section className="seller-shipping-profile"><p className="form-error">Private shipping details could not be loaded.</p><button type="button" className="button-quiet" onClick={() => void refetch()}>Try again</button></section>;

  return <section className="seller-shipping-profile" aria-labelledby="seller-shipping-profile-title">
    <div className="eyebrow">AUTOMATIC SHIPPING LABELS</div>
    <h3 id="seller-shipping-profile-title" className="story">Private return address and package</h3>
    <p className="order-meta">After payment is verified, the app buys the cheapest available postage label and deducts its cost from your seller proceeds. Paid postage may not be refundable. If no usable rate is available or postage exceeds your proceeds, the app will not buy a label and the order will need your review. Use the same ZIP as your listing’s ship-from ZIP. Enter the outside measurements and weight of your usual packed shipment.</p>
    <form className="ship-form" onSubmit={submit} data-testid="form-seller-shipping-profile">
      <label>Return name<input className="input-night" autoComplete="name" maxLength={200} required value={form.returnAddress.name} onChange={event => updateAddress('name', event.target.value)} /></label>
      <label>Street address<input className="input-night" autoComplete="address-line1" maxLength={200} required value={form.returnAddress.line1} onChange={event => updateAddress('line1', event.target.value)} /></label>
      <label>Apartment or suite (optional)<input className="input-night" autoComplete="address-line2" maxLength={200} value={form.returnAddress.line2 ?? ''} onChange={event => updateAddress('line2', event.target.value)} /></label>
      <label>City<input className="input-night" autoComplete="address-level2" maxLength={200} required value={form.returnAddress.city} onChange={event => updateAddress('city', event.target.value)} /></label>
      <div className="label-row">
        <label>State<input className="input-night" autoComplete="address-level1" maxLength={2} minLength={2} required value={form.returnAddress.state} onChange={event => updateAddress('state', event.target.value.toUpperCase())} /></label>
        <label>ZIP code<input className="input-night" autoComplete="postal-code" inputMode="numeric" maxLength={10} required value={form.returnAddress.postalCode} onChange={event => updateAddress('postalCode', event.target.value)} /></label>
      </div>
      <fieldset><legend>Usual packed package</legend>
        <div className="label-row">
          {([
            ['weightOz', 'Weight (oz)', 1120],
            ['length', 'Length (in)', 48],
            ['width', 'Width (in)', 48],
            ['height', 'Height (in)', 48],
          ] as const).map(([field, label, max]) => <label key={field}>{label}
            <input className="input-night" type="number" min={1} max={max} step="0.1" required value={form.parcel[field]} onChange={event => updateParcel(field, event.target.value)} />
          </label>)}
        </div>
      </fieldset>
      {message && <p className="success-message" role="status">{message}</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="button-gold" disabled={save.isPending} data-testid="button-save-shipping-profile">{save.isPending ? 'Saving…' : loaded && data?.configured ? 'Update shipping details' : 'Save shipping details'}</button>
    </form>
  </section>;
}
