import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BehindBucket } from "./BehindBucket";
import { bdxDroidStory } from "../../../api-server/src/data/bdxDroidStory";
import { beautyAndBeastEnchantedRoseStory } from "../../../api-server/src/data/beautyAndBeastEnchantedRoseStory";
import stories from "../../../api-server/src/data/behindBucketStories.json";
import { baymaxMochiStory } from "../../../api-server/src/data/baymaxMochiStory";
import { dollywoodChapelStory } from "../../../api-server/src/data/dollywoodChapelStory";
import { nightFlightBioluminatorStory } from "../../../api-server/src/data/nightFlightBioluminatorStory";
import { monsterHunterAirouStory } from "../../../api-server/src/data/monsterHunterAirouStory";
import { alienPizzaPlanetTruckStory } from "../../../api-server/src/data/alienPizzaPlanetTruckStory";

describe("BehindBucket", () => {
  it("renders the Alien Pizza Planet Truck page with both park releases and caveated estimates", () => {
    const story = renderToStaticMarkup(createElement(BehindBucket, {
      story: alienPizzaPlanetTruckStory,
      placement: "story",
    }));
    const sidebar = renderToStaticMarkup(createElement(BehindBucket, {
      story: alienPizzaPlanetTruckStory,
      placement: "sidebar",
    }));
    for (const detail of [
      "April 26, 2024, during Pixar Fest",
      "4.8 out of 5",
      "not verified completed-sale prices",
    ]) {
      expect(story).toContain(detail);
    }
    expect(story).toContain("June 10, 2024, with a release at Disney&#x27;s Hollywood Studios.");
    expect(story).not.toContain("<h3>Collector&#x27;s Snapshot</h3>");
    expect(story).not.toContain("<h3>One-Liner</h3>");
    expect(story).not.toContain("A weathered yellow delivery truck brings Pixar nostalgia");
    expect(story).toContain("<h3>Design Highlights</h3>");
    expect(story).toContain("<h3>Buying Checklist</h3>");
    expect(sidebar).toContain("<h3>Preservation Tips</h3>");
    expect(sidebar).toContain("<h3>Display Tips</h3>");
  });

  it("renders Design Highlights as a standalone panel for placement under the bucket image", () => {
    const story = renderToStaticMarkup(createElement(BehindBucket, {
      story: alienPizzaPlanetTruckStory,
      placement: "story",
      hiddenSectionHeadings: ["Design Highlights"],
    }));
    const highlights = renderToStaticMarkup(createElement(BehindBucket, {
      story: alienPizzaPlanetTruckStory,
      placement: "highlights",
    }));
    expect(highlights).toContain('aria-label="Design Highlights"');
    expect(highlights).toContain("<h2 class=\"story\">Design Highlights</h2>");
    expect(highlights).toContain("Yellow truck body");
    expect(highlights).toContain("Pizza Planet-themed carrying strap");
    expect(highlights).not.toContain("Buying Checklist");
    expect(story).not.toContain("<h3>Design Highlights</h3>");
    expect(story).not.toContain("Yellow truck body");
  });

  it("keeps a Design Highlights panel on entries without dedicated design notes", () => {
    const highlights = renderToStaticMarkup(createElement(BehindBucket, {
      story: "A bucket story.\n\nWhy Collectors Love It\n\nCollectors enjoy this release.",
      placement: "highlights",
      fallbackHighlights: ["Catalog note: Halloween release", "Characters: Mickey Mouse"],
    }));
    expect(highlights).toContain("<h2 class=\"story\">Design Highlights</h2>");
    expect(highlights).toContain("Dedicated design notes are not available");
    expect(highlights).toContain("Catalog note: Halloween release");
    expect(highlights).toContain("Characters: Mickey Mouse");
    expect(highlights).not.toContain("Collectors enjoy this release.");
  });

  it("renders the Monster Hunter Airou collector profile and source-grounded details", () => {
    const story = renderToStaticMarkup(createElement(BehindBucket, {
      story: monsterHunterAirouStory,
      placement: "story",
    }));
    for (const detail of [
      "Furi Furi",
      "movable arms, legs, and tail",
      "Monster Hunter popcorn cart",
      "No current resale range is supplied",
    ]) {
      expect(story).toContain(detail);
    }
    expect(story).not.toContain("<h3>Collector&#x27;s Snapshot</h3>");
    expect(story).not.toContain("<h3>One-Liner</h3>");
    expect(story).not.toContain('class="behind-bucket-intro"');
    const storyContentStart = story.indexOf('class="behind-bucket-content"');
    expect(story.indexOf("<h3>The Story</h3>", storyContentStart))
      .toBe(story.indexOf("<h3>", storyContentStart));
    expect(story).toContain("<h3>Buying Checklist</h3>");
    const withRibbon = renderToStaticMarkup(createElement(BehindBucket, {
      story: monsterHunterAirouStory,
      placement: "story",
      hiddenSectionHeadings: ["Award Recommendation"],
    }));
    expect(withRibbon).not.toContain("<h3>Award Recommendation</h3>");
    expect(story).not.toContain("<h3>Collector&#x27;s Score</h3>");
  });

  it("extracts the Buying Checklist for a dedicated left-column checklist panel", () => {
    const checklist = renderToStaticMarkup(createElement(BehindBucket, {
      story: monsterHunterAirouStory,
      placement: "checklist",
      bucketId: "universal-japan-monster-hunter-airou",
    }));
    const story = renderToStaticMarkup(createElement(BehindBucket, {
      story: monsterHunterAirouStory,
      placement: "story",
      hiddenSectionHeadings: ["Buying Checklist"],
    }));
    expect(checklist).toContain('aria-label="Buying Checklist"');
    expect(checklist.match(/type="checkbox"/g)).toHaveLength(4);
    expect(checklist).toContain("Check that the arms, legs, and tail move freely");
    expect(story).not.toContain("<h3>Buying Checklist</h3>");
    expect(story).not.toContain("Check that the arms, legs, and tail move freely");
  });

  it("renders the supplied Beauty and the Beast Enchanted Rose story", () => {
    const story = renderToStaticMarkup(createElement(BehindBucket, {
      story: beautyAndBeastEnchantedRoseStory,
      placement: "story",
    }));
    expect(story).toContain("<h2 class=\"story\">Behind the Bucket</h2>");
    for (const detail of [
      "introduced audiences to Beauty and the Beast in 1991",
      "Beast&#x27;s curse and his remaining hope",
      "September 28, 2020",
      "internal lighting",
      "The Big Pop popcorn shop",
      "reported return in 2026",
    ]) {
      expect(story).toContain(detail);
    }
  });

  it("renders the BDX Droid collector guide with the Toy Story Gingerbread House sections", () => {
    const story = renderToStaticMarkup(createElement(BehindBucket, {
      story: bdxDroidStory,
      placement: "story",
      toyStoryLayout: true,
      hiddenSectionHeadings: ["Collector's Snapshot", "Design Highlights", "Buying Checklist", "Collector's Score", "Quick Facts", "Original Selling Locations"],
    }));
    const sidebar = renderToStaticMarkup(createElement(BehindBucket, { story: bdxDroidStory, placement: "sidebar", toyStoryLayout: true }));
    const toyStory = renderToStaticMarkup(createElement(BehindBucket, { story: stories["368"], placement: "story", toyStoryLayout: true }));
    const toyStorySidebar = renderToStaticMarkup(createElement(BehindBucket, { story: stories["368"], placement: "sidebar", toyStoryLayout: true }));
    const headings = (html: string) => [...html.matchAll(/<h3>(.*?)<\/h3>/g)].map(([, heading]) => heading!.replace(/&#x27;/g, "'"));
    expect(headings(story)).toEqual(headings(toyStory));
    expect(headings(sidebar)).toEqual(headings(toyStorySidebar));
    for (const detail of ["May 22, 2026", "$29.00", "$26.99", "Galaxy&#x27;s Edge", "smaller cube-like configuration", "May 21, 2026"]) {
      expect(story).toContain(detail);
    }
    expect(story).not.toContain("<h3>Design Highlights</h3>");
    expect(story).not.toContain("<h3>Buying Checklist</h3>");
    expect(story).not.toContain("<h3>Collector's Score</h3>");
    expect(story).not.toContain("<h3>Quick Facts</h3>");
    expect(story).not.toContain("<h3>Original Selling Locations</h3>");
    expect(story).not.toContain("<li>Year: 2026</li>");
    expect(story).not.toContain("<li>Walt Disney World launch window: May 22–24, 2026</li>");
    expect(story).not.toContain("<li>BDX Droid sculpt: A compact robotic companion inspired by the droids");
    expect(story).not.toContain("<li>Confirm the original 2026 BDX Droid bucket is included.</li>");
    expect(story).not.toContain("<li>Design Appeal: 5 / 5</li>");
    expect(story).not.toContain("<li>Reference name: BDX Droid Bucket</li>");
    expect(story).not.toContain("<li>The initial Walt Disney World mobile-order pickup was across from the Milk Stand in Galaxy's Edge.</li>");
    expect(story).toContain("Droids have always helped make the Star Wars universe feel lived in.");
    expect(sidebar).toContain("<h3>Award Recommendation</h3>");
    expect(sidebar).toContain("Preliminary Collector&#x27;s Choice recommendation");
    expect(sidebar).toContain("<h3>Preservation Tips</h3>");
    expect(story).not.toContain("<h3>Preservation Tips</h3>");
  });

  it("renders the Baymax & Mochi collector guide with the Toy Story Gingerbread House sections", () => {
    const story = renderToStaticMarkup(createElement(BehindBucket, {
      story: baymaxMochiStory,
      placement: "story",
      toyStoryLayout: true,
      hiddenSectionHeadings: ["Collector's Snapshot", "Design Highlights", "Buying Checklist", "Collector's Score", "Quick Facts", "Original Selling Locations", "Estimated Market Value", "Collector's Checklist", "Source Note"],
    }));
    const sidebar = renderToStaticMarkup(createElement(BehindBucket, { story: baymaxMochiStory, placement: "sidebar", toyStoryLayout: true }));
    const fullStory = renderToStaticMarkup(createElement(BehindBucket, { story: baymaxMochiStory, placement: "story", toyStoryLayout: true }));
    const toyStory = renderToStaticMarkup(createElement(BehindBucket, { story: stories["368"], placement: "story", toyStoryLayout: true }));
    const toyStorySidebar = renderToStaticMarkup(createElement(BehindBucket, { story: stories["368"], placement: "sidebar", toyStoryLayout: true }));
    const headings = (html: string) => [...html.matchAll(/<h3>(.*?)<\/h3>/g)].map(([, heading]) => heading!.replace(/&#x27;/g, "'"));
    expect(headings(story)).toEqual(headings(toyStory));
    expect(headings(sidebar)).toEqual(headings(toyStorySidebar));
    for (const detail of [
      "wasn&#x27;t speed, power, or advanced weaponry",
      "a natural pairing for a collectible",
      "a playful little moment",
      "a miniature story rather than a traditional souvenir",
      "highest energy reading",
      "July 1, 2026",
      "Tokyo DisneySea",
    ]) {
      expect(story).toContain(detail);
    }
    for (const estimate of ["Mint / New: $79", "Excellent: $69", "Very Good: $59", "Good: $49", "Fair: Under $40"]) {
      expect(fullStory).toContain(estimate);
    }
    for (const removedDetail of [
      "Year: 2026",
      "Characters: Baymax & Mochi",
      "Theme: Disney characters / friendship",
      "Baymax character sculpt:",
      "Design Appeal: 5 / 5",
      "Reference name: Baymax &amp; Mochi Popcorn Bucket",
      "¥3,100",
      "¥3,300",
      "Tokyo Disneyland, near The Gazebo",
      "Mint / New: Market verification needed",
      "not evidence of a completed sale",
      "4.7 / 5",
      "Original 2026 Tokyo Disney Resort bucket",
      "The supplied guide identifies Tokyo Disney Resort's official menu",
    ]) {
      expect(story).not.toContain(removedDetail);
    }
    for (const heading of ["Preservation Tips", "Display Tips", "Award Recommendation"]) {
      expect(sidebar).toContain(`<h3>${heading}</h3>`);
      expect(story).not.toContain(`<h3>${heading}</h3>`);
    }
    expect(story).not.toContain("images.openai.com");
  });

  it("formats Figment like Toy Story with a full guide and separate care and award sidebar", () => {
    const story = renderToStaticMarkup(createElement(BehindBucket, { story: stories["369"], placement: "story" }));
    const sidebar = renderToStaticMarkup(createElement(BehindBucket, { story: stories["369"], placement: "sidebar" }));
    for (const heading of ["Collector's Snapshot", "The Story", "Design Highlights", "Buying Checklist", "Why This Bucket Matters", "Did You Know?", "Why Collectors Love It", "Quick Facts", "Estimated Market Value", "Collector's Verdict"]) {
      expect(story).toContain(`<h3>${heading.replace(/'/g, "&#x27;")}</h3>`);
    }
    expect(story).toContain("4.8 / 5");
    expect(story).toContain("Provisional Collector");
    expect(story).toContain("Electronics: Not yet confirmed");
    expect(story).toContain("Mint / New: To be determined");
    expect(story).toContain("Holiday Hearth Desserts");
    for (const heading of ["Preservation Tips", "Display Tips", "Award Recommendation"]) {
      expect(sidebar).toContain(`<h3>${heading}</h3>`);
      expect(story).not.toContain(`<h3>${heading}</h3>`);
    }
    expect(sidebar.match(/<li>/g)).toHaveLength(17);
    expect(sidebar).toContain("2026 Best EPCOT Holiday Popcorn Bucket");
    expect(sidebar).toContain("Preliminary Collector&#x27;s Choice Award");
    expect(sidebar).not.toContain("Mint / New");
    expect(story).not.toContain("images.openai.com");
  });
  it("uses the train layout for the Gingerbread House with its own text and 18 care/display tips", () => {
    const story = renderToStaticMarkup(createElement(BehindBucket, { story: stories["368"], placement: "story" }));
    const sidebar = renderToStaticMarkup(createElement(BehindBucket, { story: stories["368"], placement: "sidebar" }));
    for (const heading of ["Why This Bucket Matters", "Did You Know?", "Why Collectors Love It"]) {
      expect(story).toContain(`<h3>${heading}</h3>`);
    }
    expect(story).toContain("Angel Kitty");
    expect(story).not.toContain("powered movement");
    expect(sidebar.match(/<li>/g)).toHaveLength(18);
    expect(sidebar).toContain("2026 Best Pixar Holiday Popcorn Bucket");
    expect(sidebar).toContain("Preliminary Collector&#x27;s Choice Award");
    expect(story).not.toContain("<h3>Preservation Tips</h3>");
  });
  it("renders the Dollywood chapel story in the same long-form layout as the Mickey Train", () => {
    const story = renderToStaticMarkup(createElement(BehindBucket, { story: dollywoodChapelStory, placement: "story" }));
    const sidebar = renderToStaticMarkup(createElement(BehindBucket, { story: dollywoodChapelStory, placement: "sidebar" }));
    for (const heading of ["Collector's Snapshot", "The Story", "Why This Bucket Matters", "Did You Know?", "Design Highlights", "Why Collectors Love It", "Original Selling Locations", "Collector's Checklist", "Quick Facts"]) {
      expect(story).toContain(`<h3>${heading.replace(/'/g, "&#x27;")}</h3>`);
    }
    for (const heading of ["Preservation Tips", "Display Tips", "Award Recommendation"]) {
      expect(sidebar).toContain(`<h3>${heading}</h3>`);
      expect(story).not.toContain(`<h3>${heading}</h3>`);
    }
    expect(story).toContain("$59.99 plus tax");
    expect(story).toContain("December 5");
    expect(story).not.toContain("4.8 / 5");
    expect(story).not.toContain("$85–120");
  });
  it("renders the NightFlight guide in the Mickey Train format with separate care, award and value sections", () => {
    const story = renderToStaticMarkup(createElement(BehindBucket, { story: nightFlightBioluminatorStory, placement: "story" }));
    const sidebar = renderToStaticMarkup(createElement(BehindBucket, { story: nightFlightBioluminatorStory, placement: "sidebar" }));
    for (const heading of ["Collector's Snapshot", "The Story", "Why This Bucket Matters", "Did You Know?", "Design Highlights", "Why Collectors Love It", "Original Selling Locations", "Estimated Market Value", "Collector's Verdict"]) {
      expect(story).toContain(`<h3>${heading.replace(/'/g, "&#x27;")}</h3>`);
    }
    for (const heading of ["Preservation Tips", "Display Tips", "Award Recommendation"]) {
      expect(sidebar).toContain(`<h3>${heading}</h3>`);
      expect(story).not.toContain(`<h3>${heading}</h3>`);
    }
    expect(story).toContain("$50–70");
    expect(story).toContain("not verified completed-sale prices");
    expect(story).not.toContain("exact first-sale date: August");
  });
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

  it("moves care, display and award sections to the sidebar without duplicating story content", () => {
    const story = renderToStaticMarkup(createElement(BehindBucket, { story: stories["367"], placement: "story" }));
    const sidebar = renderToStaticMarkup(createElement(BehindBucket, { story: stories["367"], placement: "sidebar" }));
    for (const heading of ["Preservation Tips", "Display Tips", "Award Recommendation"]) {
      expect(sidebar).toContain(`<h3>${heading}</h3>`);
      expect(story).not.toContain(`<h3>${heading}</h3>`);
    }
    expect(sidebar.match(/<li>/g)).toHaveLength(17);
    expect(story).toContain("<h3>Why This Bucket Matters</h3>");
    expect(sidebar).not.toContain("<h3>Why This Bucket Matters</h3>");
    expect(sidebar).not.toContain("brings the charm of a Christmas toy train");
    expect(renderToStaticMarkup(createElement(BehindBucket, { story: stories["2"], placement: "sidebar" }))).toBe("");
    expect(renderToStaticMarkup(createElement(BehindBucket, { story: null, placement: "sidebar" }))).toBe("");
  });
});
