import type { ReactElement } from "react";

export interface ConditionGuideRow {
  condition: string;
  price: string;
}

export interface ConditionGuide {
  rows: ConditionGuideRow[];
  footnote: string | null;
}

const GUIDE_PREFIXES = [
  "Owner-supplied condition guide:",
  "Owner's 2025 WDW collector guide:",
];

const RANGE_PATTERN = /^(.+?)\s+\$(\d+)\s*[–—-]\s*\$?(\d+)$/;
const UNDER_PATTERN = /^(.+?)\s+under\s+\$(\d+)$/i;
const AND_UNDER_PATTERN = /^(.+?)\s+\$(\d+)\s*&\s*under$/i;
const SINGLE_PATTERN = /^(.+?)\s+\$(\d+)$/;

function parseConditionRow(candidate: string): ConditionGuideRow | null {
  const text = candidate.trim().replace(/\.$/, "");
  const range = RANGE_PATTERN.exec(text);
  if (range) return { condition: range[1].trim(), price: `$${range[2]}–$${range[3]}` };
  const under = UNDER_PATTERN.exec(text);
  if (under) return { condition: under[1].trim(), price: `Under $${under[2]}` };
  const andUnder = AND_UNDER_PATTERN.exec(text);
  if (andUnder) return { condition: andUnder[1].trim(), price: `Under $${andUnder[2]}` };
  const single = SINGLE_PATTERN.exec(text);
  if (single) return { condition: single[1].trim(), price: `$${single[2]}` };
  return null;
}

export function parseConditionGuide(method: string): ConditionGuide | null {
  const prefix = GUIDE_PREFIXES.find((candidate) => method.startsWith(candidate));
  if (!prefix) return null;
  const rows: ConditionGuideRow[] = [];
  const footnoteParts: string[] = [];
  for (const segment of method.slice(prefix.length).split(";")) {
    const parts = segment.split(". ");
    const row = parseConditionRow(parts[0]);
    if (row) {
      rows.push(row);
      if (parts.length > 1) footnoteParts.push(parts.slice(1).join(". "));
    } else if (segment.trim()) {
      footnoteParts.push(segment.trim());
    }
  }
  if (rows.length < 3) return null;
  const footnoteText = footnoteParts.join(" ").trim();
  const footnote = footnoteText
    ? /[.!?]$/.test(footnoteText)
      ? footnoteText
      : `${footnoteText}.`
    : null;
  return { rows, footnote };
}

export function ConditionGuideChart({ guide }: { guide: ConditionGuide }): ReactElement {
  return (
    <table className="condition-guide-chart">
      <tbody>
        {guide.rows.map((row) => (
          <tr key={row.condition}>
            <th scope="row">{row.condition}</th>
            <td>{row.price}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export interface MarketValueText {
  method: string;
  sourceName: string;
  asOf?: Date | string | null;
}

export function MarketValueDetails({ marketValue }: { marketValue: MarketValueText }): ReactElement {
  const guide = parseConditionGuide(marketValue.method);
  const sourceSuffix = marketValue.asOf ? ` · recorded ${marketValue.asOf}` : "";
  if (!guide) {
    return (
      <p className="market-value-source">
        {marketValue.method} · {marketValue.sourceName}
        {sourceSuffix}
      </p>
    );
  }
  return (
    <>
      <ConditionGuideChart guide={guide} />
      {guide.footnote && (
        <p className="market-value-source condition-guide-footnote">{guide.footnote}</p>
      )}
      <p className="market-value-source">
        {marketValue.sourceName}
        {sourceSuffix}
      </p>
    </>
  );
}
