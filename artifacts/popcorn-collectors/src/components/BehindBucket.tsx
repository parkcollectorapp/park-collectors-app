import { createElement } from "react";
import { Sparkles } from "lucide-react";
import { BucketBuyingChecklist } from "./BucketBuyingChecklist";
import "./behind-bucket.css";

export function BehindBucket({ story, placement = "all", toyStoryLayout = false, hiddenSectionHeadings = [], fallbackHighlights = [], bucketId = "" }: { story?: string | null; placement?: "all" | "story" | "sidebar" | "highlights" | "checklist"; toyStoryLayout?: boolean; hiddenSectionHeadings?: string[]; fallbackHighlights?: string[]; bucketId?: string }) {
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
    : sections.filter(section => !hiddenSectionHeadings.includes(section.heading));
  if (placement === "highlights") {
    const highlightSection = sections.find(section => section.heading.toLowerCase() === "design highlights");
    const highlights = highlightSection?.paragraphs ?? [];
    const fallback = fallbackHighlights.filter(Boolean);
    const renderParagraph = (body: string, key: string | number) => body.startsWith("- ")
      ? createElement("ul", { key },
        ...body.split("\n").map((tip, tipIndex) => createElement("li", { key: tipIndex }, tip.replace(/^- /, ""))))
      : createElement("p", { key }, body);
    return createElement("section", { className: "behind-bucket-panel design-highlights-panel", "aria-label": "Design Highlights" },
      createElement("div", { className: "behind-bucket-heading" },
        createElement(Sparkles, { size: 22, "aria-hidden": true }),
        createElement("div", null,
          createElement("div", { className: "eyebrow" }, "COLLECTOR GUIDE"),
          createElement("h2", { className: "story" }, "Design Highlights"))),
      createElement("div", { className: "behind-bucket-content" },
        ...(highlights.length
          ? highlights.map(renderParagraph)
          : [
            createElement("p", { className: "design-highlights-fallback", key: "fallback-note" },
              fallback.length
                ? "Dedicated design notes are not available for this bucket yet. These catalog details are shown instead:"
                : "Dedicated design notes are not available for this bucket yet."),
            ...fallback.map((detail, index) => createElement("p", { key: `fallback-${index}` }, detail)),
          ])));
  }
  if (placement === "checklist") {
    const checklistSection = sections.find(section => section.heading.toLowerCase() === "buying checklist");
    if (!checklistSection) return null;
    const lines = checklistSection.paragraphs.flatMap(paragraph =>
      paragraph.split("\n").map(line => line.trim()).filter(Boolean));
    const checklistItems = lines
      .filter(line => /^[-*]\s+/.test(line))
      .map(line => line.replace(/^[-*]\s+/, ""));
    const introLines = lines.filter(line => !/^[-*]\s+/.test(line));
    const items = checklistItems.length ? checklistItems : lines;
    if (!items.length) return null;
    return createElement(BucketBuyingChecklist, {
      bucketId,
      intro: checklistItems.length ? introLines.join(" ") : undefined,
      items,
    });
  }
  let visibleSections = displayedSections.filter(section => placement === "all" ||
    (placement === "sidebar" ? sidebarHeadings.has(section.heading) : !sidebarHeadings.has(section.heading)));
  const storySectionIndex = placement === "sidebar"
    ? -1
    : visibleSections.findIndex(section => section.heading === "The Story");
  if (storySectionIndex >= 0) {
    const storySection = visibleSections[storySectionIndex]!;
    visibleSections = [
      {
        ...storySection,
        paragraphs: intro ? [intro, ...storySection.paragraphs] : storySection.paragraphs,
      },
      ...visibleSections.filter((_, index) => index !== storySectionIndex),
    ];
  }
  const hasDedicatedStorySection = storySectionIndex >= 0;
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
        placement !== "sidebar" && intro && !hasDedicatedStorySection &&
          createElement("p", { className: "behind-bucket-intro" }, intro),
        ...visibleSections.map(({ heading, paragraphs: content }, index) => createElement("article", { className: "behind-bucket-section", key: index },
          heading && createElement("h3", null, heading),
          ...content.map((body, paragraphIndex) => body.startsWith("- ")
            ? createElement("ul", { key: paragraphIndex },
              ...body.split("\n").map((tip, tipIndex) => createElement("li", { key: tipIndex }, tip.replace(/^- /, ""))))
            : createElement("p", { key: paragraphIndex }, body)))))
      : createElement("p", { className: "behind-bucket-empty" }, "A story for this bucket is coming soon."));
}
