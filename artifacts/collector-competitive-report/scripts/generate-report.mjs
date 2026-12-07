import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { jsPDF } from "jspdf";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const data = JSON.parse(readFileSync(resolve(root, "public/report-data.json"), "utf8"));
const chart = resolve(root, "public/positioning-map.png");
const generated = spawnSync("python3", [resolve(here, "render-positioning-map.py")], { encoding: "utf8" });
if (generated.status !== 0) throw new Error(generated.stderr || "Could not render the positioning map.");

const pdf = new jsPDF({ unit: "pt", format: "letter", compress: true });
const PAGE_W = 612;
const PAGE_H = 792;
const MARGIN = 36;
const CONTENT_W = PAGE_W - MARGIN * 2;
const FOOTER_Y = 754;
const C = {
  navy: [20, 27, 55],
  navy2: [34, 43, 77],
  gold: [197, 157, 72],
  ink: [29, 38, 60],
  muted: [97, 108, 128],
  line: [224, 226, 230],
  paper: [250, 249, 246],
  paleGold: [250, 245, 231],
  paleBlue: [239, 243, 249],
  green: [35, 111, 82],
  red: [165, 75, 78],
};

function beginPage(section, pageNumber) {
  if (pageNumber > 1) pdf.addPage();
  pdf.setFillColor(...C.navy);
  pdf.rect(0, 0, PAGE_W, 27, "F");
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(8);
  pdf.setTextColor(255, 255, 255);
  pdf.text("THE PARK COLLECTORS APP", MARGIN, 18);
  pdf.setFont("helvetica", "normal");
  pdf.setTextColor(226, 214, 181);
  pdf.text("COMPETITIVE REVIEW  /  DEC 2026", PAGE_W - MARGIN, 18, { align: "right" });
  pdf.setDrawColor(...C.gold);
  pdf.setLineWidth(2);
  pdf.line(MARGIN, 40, MARGIN + 47, 40);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(9);
  pdf.setTextColor(...C.gold);
  pdf.text(section.toUpperCase(), MARGIN, 57);
  pdf.setDrawColor(...C.line);
  pdf.setLineWidth(0.7);
  pdf.line(MARGIN, FOOTER_Y, PAGE_W - MARGIN, FOOTER_Y);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(8);
  pdf.setTextColor(...C.muted);
  pdf.text("First-party app review + cited public product sources", MARGIN, FOOTER_Y + 18);
  pdf.text(String(pageNumber).padStart(2, "0"), PAGE_W - MARGIN, FOOTER_Y + 18, { align: "right" });
}

function title(text, y, size = 24) {
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(size);
  pdf.setTextColor(...C.ink);
  pdf.text(text, MARGIN, y);
}

function textLines(text, x, y, width, size = 10, color = C.ink, leading = 1.4, style = "normal") {
  pdf.setFont("helvetica", style);
  pdf.setFontSize(size);
  pdf.setTextColor(...color);
  const lines = pdf.splitTextToSize(String(text), width);
  const lineH = size * leading;
  pdf.text(lines, x, y);
  return y + lines.length * lineH;
}

function roundedBox(x, y, w, h, fill = C.paper, stroke = C.line, radius = 9) {
  pdf.setFillColor(...fill);
  pdf.setDrawColor(...stroke);
  pdf.setLineWidth(0.8);
  pdf.roundedRect(x, y, w, h, radius, radius, "FD");
}

function checkFit(y, height, label) {
  if (y + height > FOOTER_Y - 10) throw new Error(`${label} overflows its PDF page at y=${y} by ${y + height - FOOTER_Y}pt.`);
}

// Page 1: Executive summary
beginPage("Executive summary", 1);
title(data.title, 100, 29);
pdf.setFont("helvetica", "normal");
pdf.setFontSize(14);
pdf.setTextColor(...C.muted);
pdf.text(data.subtitle, MARGIN, 123);
pdf.setFontSize(8);
pdf.text(data.date + "  |  U.S.-focused feature comparison", PAGE_W - MARGIN, 123, { align: "right" });
roundedBox(MARGIN, 147, CONTENT_W, 105, C.paleBlue, [215, 222, 234]);
pdf.setFont("helvetica", "bold");
pdf.setFontSize(9);
pdf.setTextColor(...C.navy);
pdf.text("POSITIONING", MARGIN + 16, 167);
textLines(data.positioning, MARGIN + 16, 186, CONTENT_W - 32, 10, C.ink, 1.38);
title("The short answer", 281, 17);
textLines(data.summary, MARGIN, 301, CONTENT_W, 10, C.ink, 1.45);
title("Three moves that would make it stand out", 375, 16);
let ry = 397;
for (const item of data.recommendations) {
  checkFit(ry, 82, item.title);
  roundedBox(MARGIN, ry, CONTENT_W, 77, C.paper, C.line);
  pdf.setFillColor(...C.gold);
  pdf.circle(MARGIN + 18, ry + 19, 9, "F");
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(8);
  pdf.setTextColor(255, 255, 255);
  pdf.text(item.rank, MARGIN + 18, ry + 22, { align: "center" });
  pdf.setTextColor(...C.ink);
  pdf.setFontSize(10);
  pdf.text(item.title, MARGIN + 35, ry + 22);
  textLines(item.text, MARGIN + 35, ry + 39, CONTENT_W - 50, 8.2, C.muted, 1.32);
  ry += 83;
}

// Page 2: Competitive landscape
beginPage("Competitive landscape", 2);
title("Different jobs. Different strengths.", 100, 21);
textLines("The strongest alternatives are not all direct rivals. Pin-specific tools win on pin depth; general collection databases win on breadth; marketplaces win on inventory and checkout.", MARGIN, 121, CONTENT_W, 9, C.muted);
let cy = 157;
for (const comp of data.alternatives) {
  const h = 104;
  checkFit(cy, h + 5, comp.name);
  roundedBox(MARGIN, cy, CONTENT_W, h, [255, 255, 255], C.line, 8);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(11);
  pdf.setTextColor(...C.ink);
  pdf.text(comp.name, MARGIN + 12, cy + 18);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(7.5);
  pdf.setTextColor(...C.gold);
  pdf.text(comp.type.toUpperCase(), PAGE_W - MARGIN - 12, cy + 18, { align: "right" });
  let y = textLines("Pricing: " + comp.pricing, MARGIN + 12, cy + 34, CONTENT_W - 24, 7.5, C.muted, 1.2);
  y = textLines("Strength: " + comp.strength, MARGIN + 12, y + 1, CONTENT_W - 24, 7.5, C.ink, 1.2);
  textLines("Gap / lesson: " + comp.gap, MARGIN + 12, y + 1, CONTENT_W - 24, 7.5, C.ink, 1.2);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(6.5);
  pdf.setTextColor(...C.gold);
  pdf.text("Sources " + comp.sources.map((id) => `[${id}]`).join(" "), MARGIN + 12, cy + 96);
  cy += h + 8;
}
pdf.setFont("helvetica", "italic");
pdf.setFontSize(7.4);
pdf.setTextColor(...C.muted);
textLines("Funding and headcount are not included: no comparable figures were verified in the public product sources reviewed. Specialty-app strengths and gaps here are feature-level observations, not conclusions from a representative review sample.", MARGIN, Math.min(cy + 2, 724), CONTENT_W, 7.4, C.muted, 1.25, "italic");

// Page 3: Feature matrix
beginPage("Feature comparison", 3);
title("Capabilities collectors actually notice", 100, 20);
textLines(data.matrixNote, MARGIN, 121, CONTENT_W, 8, C.muted, 1.25);
const tableX = MARGIN;
const tableY = 164;
const widths = [164, 27, 59, 55, 55, 55, 55, 70];
const headers = ["Capability", "Wt.", "Park app", "MagicPin", "PIN & POP", "PinPics", "hobbyDB", "eBay"];
let xx = tableX;
const headerH = 36;
for (let i = 0; i < headers.length; i++) {
  pdf.setFillColor(...C.navy2);
  pdf.rect(xx, tableY, widths[i], headerH, "F");
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(i === 0 ? 7.3 : 6.6);
  pdf.setTextColor(255, 255, 255);
  pdf.text(pdf.splitTextToSize(headers[i], widths[i] - 7), xx + widths[i] / 2, tableY + 21, { align: "center" });
  xx += widths[i];
}
let my = tableY + headerH;
for (let r = 0; r < data.matrix.length; r++) {
  const row = data.matrix[r];
  const h = 45;
  checkFit(my, h, row.feature);
  let x = tableX;
  const vals = [row.feature, String(row.weight), row.park, row.magic, row.pop, row.pics, row.hobby, row.ebay];
  for (let c = 0; c < vals.length; c++) {
    const fill = c === 2 ? (r % 2 ? [243, 247, 244] : [236, 244, 239]) : (r % 2 ? [250, 249, 246] : [255, 255, 255]);
    pdf.setFillColor(...fill);
    pdf.setDrawColor(...C.line);
    pdf.rect(x, my, widths[c], h, "FD");
    const color = c === 2 ? C.green : (c > 2 && /strong/i.test(vals[c]) ? C.green : C.ink);
    pdf.setFont("helvetica", c === 0 || c === 2 ? "bold" : "normal");
    pdf.setFontSize(c === 0 ? 7.5 : 6.3);
    pdf.setTextColor(...color);
    const lines = pdf.splitTextToSize(vals[c], widths[c] - 7);
    pdf.text(lines, x + widths[c] / 2, my + 17, { align: "center" });
    x += widths[c];
  }
  my += h;
}
roundedBox(MARGIN, my + 13, CONTENT_W, 84, C.paleGold, [235, 224, 193]);
pdf.setFont("helvetica", "bold");
pdf.setFontSize(9);
pdf.setTextColor(...C.ink);
pdf.text("How to read this", MARGIN + 12, my + 32);
const matrixNoteY = textLines("“Strong” means the product clearly advertises the capability. “Partial” means the capability is limited or adjacent. “Not found” means it was not advertised in sources reviewed. The Park Collectors App is strong at cross-park breadth and transaction flow; custom boards and complete cross-category value history remain opportunities.", MARGIN + 12, my + 48, CONTENT_W - 24, 7.5, C.ink, 1.25);
textLines("Sources by column: Park app [11]; MagicPin [1–2]; PIN & POP [3–4]; PinPics [5–6]; hobbyDB [7–8]; eBay [9–10].", MARGIN + 12, matrixNoteY + 2, CONTENT_W - 24, 7, C.muted, 1.2);

// Page 4: Positioning map
beginPage("Positioning map", 4);
title("The open space is the park-merchandise journey", 100, 18);
textLines("The pin specialists are deep within one category. Broad databases cover many collectible types. General marketplaces move products. The Park Collectors App can own the path that connects park-specific release knowledge, all six categories, and an actual collector-to-collector transaction. (Directional read of sources [1–11].)", MARGIN, 122, CONTENT_W, 9, C.ink, 1.35);
const chartBytes = readFileSync(chart);
pdf.addImage(new Uint8Array(chartBytes), "PNG", MARGIN, 187, CONTENT_W, 335, undefined, "FAST");
title("What the map says", 552, 14);
const mapTakeaways = [
  "Pin-only competitors are the strongest benchmarks for image search, set completion, and how collectors display collections.",
  "hobbyDB is the closest benchmark for broad catalog and value tools; eBay is the benchmark for generic marketplace reach.",
  "Your advantage is a cross-park specialist workflow. The risk is being broad before each category has enough accurate, well-photographed records."
];
let ty = 576;
for (const t of mapTakeaways) {
  pdf.setFillColor(...C.gold);
  pdf.circle(MARGIN + 5, ty - 3, 2.4, "F");
  ty = textLines(t, MARGIN + 16, ty, CONTENT_W - 16, 8.5, C.ink, 1.32) + 8;
}

// Page 5: White space and Kano
beginPage("White space and opportunities", 5);
title("Win by being the trusted park collector cabinet", 100, 19);
let wy = 125;
for (const item of data.whitespace) {
  const lines = pdf.splitTextToSize(item.text, CONTENT_W - 26);
  const h = 57 + lines.length * 10.1;
  checkFit(wy, h + 10, item.title);
  roundedBox(MARGIN, wy, CONTENT_W, h, [255, 255, 255], C.line);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(10);
  pdf.setTextColor(...C.ink);
  pdf.text(item.title, MARGIN + 13, wy + 20);
  textLines(item.text, MARGIN + 13, wy + 39, CONTENT_W - 26, 8.3, C.muted, 1.32);
  wy += h + 10;
}
roundedBox(MARGIN, wy + 3, CONTENT_W, 87, C.paleBlue, [215, 222, 234]);
pdf.setFont("helvetica", "bold");
pdf.setFontSize(9);
pdf.setTextColor(...C.ink);
pdf.text("A practical product rule", MARGIN + 13, wy + 23);
textLines("Do not add another feature just because a competitor has it. First make the catalog complete enough to trust, the search fast enough to use, and the images clear enough to decide. Then turn collection boards and wanted-item matches into a reason to return.", MARGIN + 13, wy + 41, CONTENT_W - 26, 8, C.ink, 1.3);

// Page 6: Roadmap
beginPage("Action plan", 6);
title("A focused 90-day path to differentiation", 100, 20);
textLines("Prioritize repeated collector friction before adding disconnected features. Keep app access free as the owner directed; any Marketplace selling fees remain a separate transaction cost.", MARGIN, 122, CONTENT_W, 9, C.muted, 1.35);
let ay = 164;
for (const phase of data.actionPlan) {
  const steps = pdf.splitTextToSize(phase.steps, CONTENT_W - 30);
  const measure = pdf.splitTextToSize("Measure: " + phase.measure, CONTENT_W - 30);
  const h = 47 + (steps.length + measure.length) * 11;
  checkFit(ay, h + 10, phase.title);
  roundedBox(MARGIN, ay, CONTENT_W, h, [255, 255, 255], C.line);
  pdf.setFillColor(...C.navy2);
  pdf.roundedRect(MARGIN + 11, ay + 12, 72, 21, 8, 8, "F");
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(7.3);
  pdf.setTextColor(255, 255, 255);
  pdf.text(phase.when, MARGIN + 47, ay + 26, { align: "center" });
  pdf.setTextColor(...C.ink);
  pdf.setFontSize(11);
  pdf.text(phase.title, MARGIN + 94, ay + 27);
  let y = textLines(phase.steps, MARGIN + 15, ay + 52, CONTENT_W - 30, 8.3, C.ink, 1.32);
  textLines("Measure: " + phase.measure, MARGIN + 15, y + 5, CONTENT_W - 30, 7.8, C.green, 1.28);
  ay += h + 12;
}
roundedBox(MARGIN, ay + 3, CONTENT_W, 54, C.paleGold, [235, 224, 193]);
pdf.setFont("helvetica", "bold");
pdf.setFontSize(8.5);
pdf.setTextColor(...C.ink);
pdf.text("Success is not feature count.", MARGIN + 12, ay + 23);
textLines("It is collectors finding the right item, trusting its details, saving it, and completing a safe purchase or trade.", MARGIN + 12, ay + 39, CONTENT_W - 24, 8, C.ink, 1.25);

// Page 7: Sources and limitations
beginPage("Sources and limitations", 7);
title("Source notes", 100, 20);
textLines("Every competitor claim below links to a public source. Sources were reviewed for product features and pricing on December 7, 2026. The app's own features were checked against the workspace code and live Preview.", MARGIN, 121, CONTENT_W, 8.5, C.muted, 1.3);
const colGap = 16;
const sourceW = (CONTENT_W - colGap) / 2;
const colX = [MARGIN, MARGIN + sourceW + colGap];
const colY = [165, 165];
for (let index = 0; index < data.sources.length; index++) {
  const source = data.sources[index];
  const col = index < Math.ceil(data.sources.length / 2) ? 0 : 1;
  const y0 = colY[col];
  const x0 = colX[col];
  const titleLines = pdf.splitTextToSize(`[${source.id}] ${source.label}`, sourceW - 12);
  const urlLines = source.url ? pdf.splitTextToSize(source.url, sourceW - 12) : [];
  const supportsLines = pdf.splitTextToSize(source.supports, sourceW - 12);
  const h = 13 + titleLines.length * 8 + urlLines.length * 7 + supportsLines.length * 7;
  checkFit(y0, h, source.label);
  roundedBox(x0, y0 - 6, sourceW, h + 3, [255, 255, 255], C.line, 5);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(6.9);
  pdf.setTextColor(...C.ink);
  pdf.text(titleLines, x0 + 6, y0 + 4);
  let y = y0 + 4 + titleLines.length * 8;
  if (source.url) {
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(5.7);
    pdf.setTextColor(40, 89, 145);
    pdf.text(urlLines, x0 + 6, y, { url: source.url });
    y += urlLines.length * 7;
  }
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(6);
  pdf.setTextColor(...C.muted);
  pdf.text(supportsLines, x0 + 6, y);
  colY[col] += h + 4;
}
const sy = Math.max(...colY) + 3;
const methodLines = pdf.splitTextToSize(data.methodNote, CONTENT_W - 18);
checkFit(sy + 7, 20 + methodLines.length * 9, "Method note");
roundedBox(MARGIN, sy + 7, CONTENT_W, 18 + methodLines.length * 9, C.paleGold, [235, 224, 193], 6);
pdf.setFont("helvetica", "bold");
pdf.setFontSize(7.2);
pdf.setTextColor(...C.ink);
pdf.text("Limitations", MARGIN + 9, sy + 21);
pdf.setFont("helvetica", "normal");
pdf.setFontSize(6.6);
pdf.setTextColor(...C.ink);
pdf.text(methodLines, MARGIN + 9, sy + 32);

const output = resolve(root, "public/competitive-analysis.pdf");
writeFileSync(output, Buffer.from(pdf.output("arraybuffer")));
console.log(`Wrote ${output}; pages=${pdf.getNumberOfPages()}`);
