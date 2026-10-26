import { createElement } from "react";

export function RareFact({ fact }: { fact?: string | null }) {
  if (!fact) return null;
  return createElement("p", { className: "detail-notes" },
    createElement("strong", null, "Rare fact"), ": ", fact);
}
