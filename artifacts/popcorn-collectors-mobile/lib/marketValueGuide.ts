/**
 * Condition-guide parsing for market values — a line-for-line port of the
 * website's MarketValueGuide (artifacts/popcorn-collectors/src/components/
 * MarketValueGuide.tsx). The owner's condition guides are stored as prose
 * in bucket_market_values.method; this turns them back into chart rows.
 */

export interface ConditionGuideRow {
  condition: string;
  price: string;
}

export interface ConditionGuide {
  rows: ConditionGuideRow[];
  footnote: string | null;
}

const GUIDE_PREFIXES = ['Owner-supplied condition guide:', "Owner's 2025 WDW collector guide:"];

const RANGE_PATTERN = /^(.+?)\s+\$(\d+)\s*[–—-]\s*\$?(\d+)$/;
const UNDER_PATTERN = /^(.+?)\s+under\s+\$(\d+)$/i;
const AND_UNDER_PATTERN = /^(.+?)\s+\$(\d+)\s*&\s*under$/i;
const SINGLE_PATTERN = /^(.+?)\s+\$(\d+)$/;

function parseConditionRow(candidate: string): ConditionGuideRow | null {
  const text = candidate.trim().replace(/\.$/, '');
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
  for (const segment of method.slice(prefix.length).split(';')) {
    const parts = segment.split('. ');
    const row = parseConditionRow(parts[0]);
    if (row) {
      rows.push(row);
      if (parts.length > 1) footnoteParts.push(parts.slice(1).join('. '));
    } else if (segment.trim()) {
      footnoteParts.push(segment.trim());
    }
  }
  if (rows.length < 3) return null;
  const footnoteText = footnoteParts.join(' ').trim();
  const footnote = footnoteText ? (/[.!?]$/.test(footnoteText) ? footnoteText : `${footnoteText}.`) : null;
  return { rows, footnote };
}

/** The website's formatMoney (Intl currency, at most 2 fraction digits). */
export function formatMoneyValue(value: number, currency = 'USD'): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: 2 }).format(value);
}
