import { createElement } from "react";
import { Sparkles } from "lucide-react";
import "./behind-bucket.css";

export function BehindBucket({ story }: { story?: string | null }) {
  const paragraphs = story?.split(/\n{2,}/).map(part => part.trim()).filter(Boolean) ?? [];
  const intro = paragraphs[0]?.replace(/:$/, "");
  const sections = paragraphs.slice(1).map((paragraph, index) => {
    const separator = paragraph.indexOf(":");
    return separator > 0
      ? { heading: paragraph.slice(0, separator), body: paragraph.slice(separator + 1).trim() }
      : { heading: `Story ${index + 1}`, body: paragraph };
  });

  return createElement("section", { className: "behind-bucket-panel", "aria-label": "Behind the Bucket" },
    createElement("div", { className: "behind-bucket-heading" },
      createElement(Sparkles, { size: 22, "aria-hidden": true }),
      createElement("div", null,
        createElement("div", { className: "eyebrow" }, "COLLECTOR STORY"),
        createElement("h2", { className: "story" }, "Behind the Bucket"))),
    story
      ? createElement("div", { className: "behind-bucket-content" },
        intro && createElement("p", { className: "behind-bucket-intro" }, intro),
        ...sections.map(({ heading, body }) => createElement("article", { className: "behind-bucket-section", key: heading },
          createElement("h3", null, heading),
          createElement("p", null, body))))
      : createElement("p", { className: "behind-bucket-empty" }, "A story for this bucket is coming soon."));
}
