import { useState } from 'react';
import { Share2 } from 'lucide-react';

// Public URL verified through the project's deployment metadata.
export const marketplaceShareUrl = (id: string) =>
  `https://buckets.herewegovacations.com/listings/${encodeURIComponent(id)}`;

export const marketplaceBundleShareUrl = (ids: number[]) => {
  const url = new URL(marketplaceShareUrl(String(ids[0])));
  url.pathname = '/listings';
  url.search = '';
  url.searchParams.set('bundle', ids.join(','));
  return url.toString();
};

export function ShareListingButton({ id, name }: { id: string; name: string }) {
  const [notice, setNotice] = useState('');
  const [manual, setManual] = useState(false);
  const url = marketplaceShareUrl(id);
  const share = async () => {
    setNotice('');
    setManual(false);
    if (navigator.share) {
      try {
        await navigator.share({ title: name, text: `${name} — The Park Collectors App`, url });
        return;
      } catch (error) {
        if (error && typeof error === 'object' && 'name' in error && error.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setNotice('Listing link copied. Paste it into your post or message.');
    } catch {
      setManual(true);
      setNotice('Copy this listing link to share it.');
    }
  };
  return <div className="listing-share">
    <button type="button" className="small-action" onClick={() => void share()} data-testid={`button-share-listing-${id}`}><Share2 size={15} aria-hidden="true" /> Share listing</button>
    {notice && <p role="status">{notice}</p>}
    {manual && <label>Listing link<input className="input-night" readOnly value={url} onFocus={event => event.currentTarget.select()} /></label>}
  </div>;
}
