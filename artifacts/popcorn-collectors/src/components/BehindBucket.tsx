import { createElement } from "react";
import { Sparkles } from "lucide-react";
import "./behind-bucket.css";

export function BehindBucket({ story }: { story?: string | null }) {
  const paragraphs = story?.split(/\n{2,}/).map(part => part.trim()).filter(Boolean) ?? [];
  const intro = paragraphs[0]?.replace(/:$/, "");
  const namedHeadings = new Set(["Why This Bucket Matters", "Did You Know?", "Why Collectors Love It", "Preservation Tips", "Display Tips", "Award Recommendation"]);
  const sections: { heading: string; paragraphs: string[] }[] = [];
  let namedSection = false;
  for (const paragraph of paragraphs.slice(1)) {
    if (namedHeadings.has(paragraph)) {
      sections.push({ heading: paragraph, paragraphs: [] });
      namedSection = true;
      continue;
    }
    if (namedSection) {
      sections[sections.length - 1].paragraphs.push(paragraph);
      continue;
    }
    const separator = paragraph.indexOf(":");
    sections.push(separator > 0
      ? { heading: paragraph.slice(0, separator), paragraphs: [paragraph.slice(separator + 1).trim()] }
      : { heading: "", paragraphs: [paragraph] });
  }

  return createElement("section", { className: "behind-bucket-panel", "aria-label": "Behind the Bucket" },
    createElement("div", { className: "behind-bucket-heading" },
      createElement(Sparkles, { size: 22, "aria-hidden": true }),
      createElement("div", null,
        createElement("div", { className: "eyebrow" }, "COLLECTOR STORY"),
        createElement("h2", { className: "story" }, "Behind the Bucket"))),
    story
      ? createElement("div", { className: "behind-bucket-content" },
        intro && createElement("p", { className: "behind-bucket-intro" }, intro),
        ...sections.map(({ heading, paragraphs: content }, index) => createElement("article", { className: "behind-bucket-section", key: index },
          heading && createElement("h3", null, heading),
          ...content.map((body, paragraphIndex) => body.startsWith("- ")
            ? createElement("ul", { key: paragraphIndex },
              ...body.split("\n").map((tip, tipIndex) => createElement("li", { key: tipIndex }, tip.replace(/^- /, ""))))
            : createElement("p", { key: paragraphIndex }, body)))))
      : createElement("p", { className: "behind-bucket-empty" }, "A story for this bucket is coming soon."));
}
