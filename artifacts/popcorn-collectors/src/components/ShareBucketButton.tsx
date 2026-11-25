import { useState } from 'react';
import { Share2 } from 'lucide-react';

export const bucketShareUrl = (id: string) =>
  `https://buckets.herewegovacations.com/bucket/${encodeURIComponent(id)}`;

export function ShareBucketButton({ id, name }: { id: string; name: string }) {
  const [notice, setNotice] = useState('');
  const [manual, setManual] = useState(false);
  const url = bucketShareUrl(id);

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
      setNotice('Bucket link copied. Paste it into your post or message.');
    } catch {
      setManual(true);
      setNotice('Copy this bucket link to share it.');
    }
  };

  return <div className="detail-share">
    <button type="button" className="small-action" onClick={() => void share()} data-testid={`button-share-bucket-${id}`}>
      <Share2 size={15} aria-hidden="true" /> Share bucket
    </button>
    {notice && <p role="status">{notice}</p>}
    {manual && <label>Bucket link<input className="input-night" readOnly value={url} onFocus={event => event.currentTarget.select()} /></label>}
  </div>;
}
