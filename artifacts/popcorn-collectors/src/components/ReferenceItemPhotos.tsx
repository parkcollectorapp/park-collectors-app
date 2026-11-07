import type { ReferenceCatalogItem } from '@/lib/referenceCatalog';
import { ItemPhoto } from './CatalogChooser';

export function ReferenceItemPhotos({ item }: { item: ReferenceCatalogItem }) {
  return <div className="rc-detail-photo surface">
    {item.setImage && <h2 className="story rc-photo-heading">Individual pin</h2>}
    <ItemPhoto item={item} />
    {item.imageCredit && <p className="ref-credit">Photo: {item.imageCredit}</p>}
    {item.setImage && <figure className="rc-set-photo">
      <h2 className="story rc-photo-heading">Complete set / assortment</h2>
      <ItemPhoto item={{ ...item, imageUrl: item.setImage.url, name: item.setImage.caption }} />
      <figcaption>{item.setImage.caption}<span className="ref-credit">Photo: {item.setImage.credit}</span></figcaption>
    </figure>}
  </div>;
}
