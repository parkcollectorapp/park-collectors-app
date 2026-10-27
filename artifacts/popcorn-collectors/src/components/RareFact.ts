import { createElement } from "react";
import { Sparkles } from "lucide-react";

export function RareFact({ fact }: { fact?: string | null }) {
  if (!fact) return null;
  return createElement("section", { className: "rare-fact-panel", "aria-label": "Rare fact" },
    createElement("div", { className: "rare-fact-heading" },
      createElement(Sparkles, { size: 23, "aria-hidden": true }),
      createElement("h2", { className: "story" }, "Rare fact")),
    createElement("p", null, fact));
}
