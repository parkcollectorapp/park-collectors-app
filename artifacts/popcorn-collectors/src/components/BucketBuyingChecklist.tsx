import { useEffect, useState } from "react";
import { ListChecks } from "lucide-react";
import "./behind-bucket.css";

type BucketBuyingChecklistProps = {
  bucketId: string;
  intro?: string;
  items: string[];
};

const STORAGE_PREFIX = "park-collectors:buying-checklist:";

function readCheckedItems(storageKey: string) {
  if (typeof window === "undefined") return new Set<string>();
  try {
    const saved = JSON.parse(window.localStorage.getItem(storageKey) ?? "[]");
    return new Set<string>(Array.isArray(saved) ? saved.filter((item): item is string => typeof item === "string") : []);
  } catch {
    return new Set<string>();
  }
}

export function BucketBuyingChecklist({ bucketId, intro, items }: BucketBuyingChecklistProps) {
  const storageKey = `${STORAGE_PREFIX}${bucketId}`;
  const [checkedItems, setCheckedItems] = useState(() => readCheckedItems(storageKey));
  const itemKeys = items.map((item, index) => `${index}:${item}`);

  useEffect(() => {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify([...checkedItems]));
    } catch {
      // Keep the checklist usable for this visit if browser storage is unavailable.
    }
  }, [checkedItems, storageKey]);

  const toggleItem = (key: string) => {
    setCheckedItems(current => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  return (
    <section className="behind-bucket-panel bucket-buying-checklist" aria-label="Buying Checklist">
      <div className="behind-bucket-heading">
        <ListChecks size={22} aria-hidden="true" />
        <div>
          <div className="eyebrow">COLLECTOR GUIDE</div>
          <h2 className="story">Buying Checklist</h2>
        </div>
      </div>
      <div className="behind-bucket-content">
        {intro && <p className="buying-checklist-intro">{intro}</p>}
        <ul className="buying-checklist-items">
          {items.map((item, index) => {
            const key = itemKeys[index]!;
            return (
              <li key={key}>
                <label>
                  <input
                    type="checkbox"
                    checked={checkedItems.has(key)}
                    onChange={() => toggleItem(key)}
                  />
                  <span>{item}</span>
                </label>
              </li>
            );
          })}
        </ul>
        <p className="buying-checklist-progress" aria-live="polite">
          {items.filter((_, index) => checkedItems.has(itemKeys[index]!)).length} of {items.length} checked
        </p>
      </div>
    </section>
  );
}
