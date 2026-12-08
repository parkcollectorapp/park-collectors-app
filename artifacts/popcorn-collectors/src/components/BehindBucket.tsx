import { createElement } from "react";
import { Sparkles } from "lucide-react";
import "./behind-bucket.css";

export function BehindBucket({ story, placement = "all", toyStoryLayout = false, hiddenSectionHeadings = [] }: { story?: string | null; placement?: "all" | "story" | "sidebar"; toyStoryLayout?: boolean; hiddenSectionHeadings?: string[] }) {
  const paragraphs = story?.split(/\n{2,}/).map(part => part.trim()).filter(Boolean) ?? [];
  const intro = paragraphs[0]?.replace(/:$/, "");
  const namedHeadings = new Set(["Why This Bucket Matters", "Did You Know?", "Why Collectors Love It", "Preservation Tips", "Display Tips", "Award Recommendation", "Collector's Snapshot", "One-Liner", "The Story", "Collector Spotlight — Figment's Christmas Makeover", "Collector Spotlight — Protecting the Popcorn", "Collector Spotlight — A Droid That Transforms", "Another Fun Fact", "Collector's Memory", "Design Highlights", "Buying Checklist", "Collector's Note", "Collector's Takeaway", "Collector's Score", "Quick Facts", "Original Selling Locations", "Estimated Market Value", "Collector's Checklist", "Editor's Assessment", "Collector's Verdict", "Publication Note", "Source Note"]);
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

  const sidebarHeadings = new Set(["Preservation Tips", "Display Tips", "Award Recommendation"]);
  const displayedSections = toyStoryLayout
    ? (() => {
      const order = ["Why This Bucket Matters", "Did You Know?", "Why Collectors Love It", "Preservation Tips", "Display Tips", "Award Recommendation"];
      const grouped = new Map(order.map(heading => [heading, [] as string[]]));
      const headingFor = (heading: string) => {
        if (sidebarHeadings.has(heading)) return heading;
        if (heading === "Why This Bucket Matters" || heading === "Why Collectors Love It" ||
          heading === "Collector's Note" || heading === "Collector's Takeaway" ||
          heading === "Editor's Assessment" || heading === "Collector's Verdict" ||
          heading.startsWith("Collector Spotlight —")) return "Why Collectors Love It";
        if (heading === "One-Liner" || heading === "The Story") return "Why This Bucket Matters";
        return "Did You Know?";
      };
      for (const section of sections) {
        if (hiddenSectionHeadings.includes(section.heading)) continue;
        grouped.get(headingFor(section.heading))?.push(...section.paragraphs);
      }
      return order.map(heading => ({ heading, paragraphs: grouped.get(heading)! }));
    })()
    : sections;
  const visibleSections = displayedSections.filter(section => placement === "all" ||
    (placement === "sidebar" ? sidebarHeadings.has(section.heading) : !sidebarHeadings.has(section.heading)));
  if (placement === "sidebar" && !visibleSections.length) return null;
  const title = placement === "sidebar" ? "Care, display & awards" : "Behind the Bucket";
  return createElement("section", { className: "behind-bucket-panel", "aria-label": title },
    createElement("div", { className: "behind-bucket-heading" },
      createElement(Sparkles, { size: 22, "aria-hidden": true }),
      createElement("div", null,
        createElement("div", { className: "eyebrow" }, placement === "sidebar" ? "COLLECTOR GUIDE" : "COLLECTOR STORY"),
        createElement("h2", { className: "story" }, title))),
    story
      ? createElement("div", { className: "behind-bucket-content" },
        placement !== "sidebar" && intro && createElement("p", { className: "behind-bucket-intro" }, intro),
        ...visibleSections.map(({ heading, paragraphs: content }, index) => createElement("article", { className: "behind-bucket-section", key: index },
          heading && createElement("h3", null, heading),
          ...content.map((body, paragraphIndex) => body.startsWith("- ")
            ? createElement("ul", { key: paragraphIndex },
              ...body.split("\n").map((tip, tipIndex) => createElement("li", { key: tipIndex }, tip.replace(/^- /, ""))))
            : createElement("p", { key: paragraphIndex }, body)))))
      : createElement("p", { className: "behind-bucket-empty" }, "A story for this bucket is coming soon."));
}
