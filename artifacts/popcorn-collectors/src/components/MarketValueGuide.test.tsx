import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MarketValueDetails, parseConditionGuide } from "./MarketValueGuide";

const DOOM_METHOD =
  "Owner-supplied condition guide: Mint / New $65–90; Excellent $55–64; Very Good $45–54; Good $30–44; Fair under $30. Preliminary editorial estimates, not verified completed resale prices.";
const AIROU_METHOD =
  "Owner-supplied condition guide: Mint / New $50–70; Excellent $40–49; Very Good $30–39; Good $20–29; Fair under $20.";
const WDW_METHOD =
  "Owner's 2025 WDW collector guide: Fair under $65; Good $79; Very Good $94; Excellent $109; Mint $135.";

describe("MarketValueDetails", () => {
  it("renders the owner condition guide as a chart with the bucket's own values", () => {
    const html = renderToStaticMarkup(
      createElement(MarketValueDetails, {
        marketValue: { method: DOOM_METHOD, sourceName: "Owner's collector guide data", asOf: "2026-12-24" },
      }),
    );
    expect(html).toContain("condition-guide-chart");
    for (const text of ["Mint / New", "$65–$90", "Excellent", "$55–$64", "Very Good", "$45–$54", "Good", "$30–$44", "Fair", "Under $30"]) {
      expect(html).toContain(text);
    }
    expect(html).toContain("Preliminary editorial estimates, not verified completed resale prices.");
    expect(html).not.toContain("Owner-supplied condition guide:");
    expect(html).toContain("Owner&#x27;s collector guide data · recorded 2026-12-24");
  });

  it("parses each owner guide's own numbers, including the 2025 WDW single-price format", () => {
    expect(parseConditionGuide(AIROU_METHOD)?.rows).toEqual([
      { condition: "Mint / New", price: "$50–$70" },
      { condition: "Excellent", price: "$40–$49" },
      { condition: "Very Good", price: "$30–$39" },
      { condition: "Good", price: "$20–$29" },
      { condition: "Fair", price: "Under $20" },
    ]);
    expect(parseConditionGuide(WDW_METHOD)?.rows).toEqual([
      { condition: "Fair", price: "Under $65" },
      { condition: "Good", price: "$79" },
      { condition: "Very Good", price: "$94" },
      { condition: "Excellent", price: "$109" },
      { condition: "Mint", price: "$135" },
    ]);
  });

  it("renders the plain paragraph for a non-guide method", () => {
    const html = renderToStaticMarkup(
      createElement(MarketValueDetails, {
        marketValue: { method: "Based on completed eBay sales for this design.", sourceName: "eBay sold listings", asOf: "2026-11-01" },
      }),
    );
    expect(html).not.toContain("condition-guide-chart");
    expect(html).toContain("Based on completed eBay sales for this design. · eBay sold listings · recorded 2026-11-01");
  });

  it("falls back to the paragraph when a guide is malformed", () => {
    const method = "Owner-supplied condition guide: Mint / New $65–90.";
    expect(parseConditionGuide(method)).toBeNull();
    const html = renderToStaticMarkup(
      createElement(MarketValueDetails, {
        marketValue: { method, sourceName: "Owner's collector guide data", asOf: "2026-12-24" },
      }),
    );
    expect(html).not.toContain("condition-guide-chart");
    expect(html).toContain("Owner-supplied condition guide: Mint / New $65–90.");
  });
});
