import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BehindBucket } from "./BehindBucket";
import stories from "../../../api-server/src/data/behindBucketStories.json";

describe("BehindBucket", () => {
  it("shows the section with a clear empty state on buckets without a story", () => {
    const html = renderToStaticMarkup(createElement(BehindBucket, { story: null }));
    expect(html).toMatch(/aria-label="Behind the Bucket"/);
    expect(html).toMatch(/<h2 class="story">Behind the Bucket<\/h2>/);
    expect(html).toMatch(/A story for this bucket is coming soon\./);
  });

  it("renders headings and escapes supplied text", () => {
    const html = renderToStaticMarkup(createElement(BehindBucket, {
      story: "The Story Behind the Bucket:\n\nThe Shift to 3D Sculpting: Sculpted <Mickey>.\n\nFeature Set: Light-up ears.",
    }));
    expect(html).toMatch(/<h3>The Shift to 3D Sculpting<\/h3>/);
    expect(html).toMatch(/Sculpted &lt;Mickey&gt;\./);
    expect(html).toMatch(/<h3>Feature Set<\/h3>/);
    expect(html).not.toContain("<Mickey>");
  });

  it("renders the train's named sections with separate preservation and display lists", () => {
    const html = renderToStaticMarkup(createElement(BehindBucket, { story: stories["367"] }));
    for (const heading of ["Why This Bucket Matters", "Did You Know?", "Why Collectors Love It", "Preservation Tips", "Display Tips", "Award Recommendation"]) {
      expect(html).toContain(`<h3>${heading}</h3>`);
    }
    expect(html.match(/<li>/g)).toHaveLength(17);
    expect(html.match(/<ul>/g)).toHaveLength(2);
    expect(html).toContain("Add soft holiday lighting:");
    expect(html).toContain("<p>2026 Best Holiday Interactive Popcorn Bucket</p>");
    expect(html).toContain("<p>Preliminary award recommendation</p>");
    expect(html).toContain("Remove batteries for storage:");
    expect(html).toContain("Store it securely:");
  });
});
