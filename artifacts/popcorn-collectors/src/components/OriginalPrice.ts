import { createElement } from "react";

/** Retail price text is owner-supplied, not a resale value or a member's paid amount. */
export function OriginalPrice({ price }: { price?: string | null }) {
  if (!price) return null;
  return createElement("p", { className: "detail-year" },
    createElement("strong", null, "Original price"), ": ", price);
}
