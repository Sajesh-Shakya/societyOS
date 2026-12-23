/** Production tech pack as a vector PDF (pdf-lib). Flats are drawn from the same paths as the on-screen SVG. */
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage, type RGB } from "pdf-lib";
import { BRAND } from "../config";
import { FLAT_VIEW_LABEL, buildFlat, decorationRect, type FlatView } from "../domain/flats";
import { LEDGER_DISCLAIMER } from "../domain/ledger";
import { panelColour } from "../domain/schema";
import { formatMeasure } from "../domain/sizing";
import { LABEL_REMINDER, type TechPack } from "../domain/techpack";

const A4: [number, number] = [595.28, 841.89];
const M = 40;
const INK = rgb(0.07, 0.07, 0.09);
const MUTE = rgb(0.42, 0.44, 0.48);
const LINE = rgb(0.85, 0.86, 0.88);

const hexRgb = (hex: string): RGB => {
  const n = parseInt(hex.slice(1), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};

/** Standard PDF fonts are WinAnsi only: map the few symbols we use and drop anything else unencodable. */
export function pdfSafe(text: string): string {
  return text
    .replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2248/g, "~").replace(/\u00D7/g, "x").replace(/\u2265/g, ">=").replace(/\s+/g, " ")
    .replace(/[^\x20-\x7E\u00A1-\u00FF]/g, "?");
}

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const lines: string[] = [];
  let cur = "";
  for (const word of pdfSafe(text).split(" ")) {
    const next = cur ? `${cur} ${word}` : word;
    if (font.widthOfTextAtSize(next, size) <= width || !cur) cur = next;
    else { lines.push(cur); cur = word; }
  }
  if (cur) lines.push(cur);
  return lines;
}

export async function renderTechPackPdf(pack: TechPack, opts: { unit: "cm" | "in"; baseUrl: string }): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(pdfSafe(`Tech pack ${pack.header.styleRef} v${pack.header.version}`));
  pdf.setCreator(BRAND.name);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  let page!: PDFPage;
  let y = 0;
  let pageNo = 0;

  const text = (s: string, x: number, yy: number, size = 9, f = font, color = INK) => page.drawText(pdfSafe(s), { x, y: yy, size, font: f, color });
  const newPage = (title: string) => {
    page = pdf.addPage(A4);
    pageNo += 1;
    text(BRAND.name.toUpperCase(), M, A4[1] - 34, 8, bold, MUTE);
    text(`${pack.header.styleRef}  |  v${pack.header.version}  |  ${pack.header.date}  |  page ${pageNo}`, A4[0] - M - 250, A4[1] - 34, 8, font, MUTE);
    text(title, M, A4[1] - 60, 16, bold);
    page.drawLine({ start: { x: M, y: A4[1] - 68 }, end: { x: A4[0] - M, y: A4[1] - 68 }, thickness: 0.7, color: LINE });
    y = A4[1] - 88;
  };
  const ensure = (need: number, title: string) => { if (y - need < M + 10) newPage(`${title} (cont.)`); };
  const heading = (s: string) => { y -= 6; text(s, M, y, 11, bold); y -= 16; };
  const para = (s: string, size = 9, color = INK, indent = 0) => {
    for (const l of wrap(s, font, size, A4[0] - M * 2 - indent)) { text(l, M + indent, y, size, font, color); y -= size + 3.5; }
  };
  const table = (cols: { label: string; w: number }[], rows: string[][], title: string) => {
    const drawHead = () => {
      let x = M;
      for (const c of cols) { text(c.label, x + 3, y, 8, bold, MUTE); x += c.w; }
      y -= 5;
      page.drawLine({ start: { x: M, y }, end: { x: A4[0] - M, y }, thickness: 0.7, color: LINE });
      y -= 11;
    };
    drawHead();
    for (const row of rows) {
      const cells = row.map((cell, i) => wrap(cell, font, 8.5, cols[i].w - 6));
      const h = Math.max(...cells.map((c) => c.length)) * 11 + 4;
      if (y - h < M + 10) { newPage(`${title} (cont.)`); drawHead(); }
      let x = M;
      cells.forEach((ls, i) => { ls.forEach((l, j) => text(l, x + 3, y - j * 11, 8.5)); x += cols[i].w; });
      y -= h;
      page.drawLine({ start: { x: M, y: y + 7 }, end: { x: A4[0] - M, y: y + 7 }, thickness: 0.4, color: LINE });
    }
    y -= 6;
  };

  // ---- Page 1: header, colours, BOM
  newPage("Production tech pack");
  const head: [string, string][] = [
    ["Style ref", pack.header.styleRef], ["Design", pack.header.designName],
    ["Style", `${pack.header.styleName}${pack.header.variant ? ` / ${pack.header.variant}` : ""}`],
    ["Version", `v${pack.header.version} (immutable, saved ${pack.header.date})`],
    ["Buyer", BRAND.merchantOfRecord], ["Classification", pack.header.hsNote],
  ];
  for (const [k, v] of head) { text(k, M, y, 9, bold, MUTE); text(v, M + 90, y, 9); y -= 14; }
  heading("Colourways");
  for (const c of pack.colours) {
    page.drawRectangle({ x: M, y: y - 3, width: 22, height: 12, color: hexRgb(c.hex), borderColor: MUTE, borderWidth: 0.5 });
    text(`${c.panel} (${c.kind})`, M + 30, y, 9, bold);
    text(`${c.hex}   ${c.pantone}`, M + 210, y, 9);
    y -= 17;
  }
  para("Pantone references are nearest screen approximations. Approve lab dips before bulk dyeing.", 8, MUTE);
  heading("Bill of materials");
  table([{ label: "ITEM", w: 130 }, { label: "SPECIFICATION", w: A4[0] - M * 2 - 130 }], pack.bom.map((b) => [b.item, b.spec]), "Bill of materials");
  ensure(40, "Labelling");
  para(LABEL_REMINDER, 8.5, INK);

  // ---- Page 2: flats
  newPage("Flat sketches & placement (mm)");
  const views: FlatView[] = ["front", "back", "left"];
  if (pack.config.decorations.some((d) => d.zoneId === "right-sleeve")) views.push("right");
  const colW = (A4[0] - M * 2 - 20) / 2;
  const boxH = views.length > 2 ? 300 : 420;
  views.forEach((view, i) => {
    const bx = M + (i % 2) * (colW + 20);
    const top = y - Math.floor(i / 2) * (boxH + 40);
    const flat = buildFlat(pack.style, pack.config.variantId, view, pack.config.layoutId);
    const scale = Math.min(colW / flat.bounds.w, boxH / flat.bounds.h);
    const ox = bx + (colW - flat.bounds.w * scale) / 2 - flat.bounds.x * scale;
    const oy = top + flat.bounds.y * scale;
    text(FLAT_VIEW_LABEL[view].toUpperCase(), bx, top + 6, 8, bold, MUTE);
    for (const part of flat.parts) {
      const colour = hexRgb(panelColour(pack.config, part.panel));
      if (part.role === "fill") page.drawSvgPath(part.d, { x: ox, y: oy, scale, color: colour, borderColor: INK, borderWidth: 0.6 });
      else page.drawSvgPath(part.d, { x: ox, y: oy, scale, borderColor: colour, borderWidth: Math.max(0.5, (part.strokeWidth ?? 3) * scale) });
    }
    for (const fz of flat.zones) {
      const decos = pack.config.decorations.filter((d) => d.zoneId === fz.zone.id);
      const zx = ox + fz.x * scale;
      const zy = oy - (fz.y + fz.h) * scale;
      page.drawRectangle({ x: zx, y: zy, width: fz.w * scale, height: fz.h * scale, borderColor: decos.length ? rgb(0.85, 0.1, 0.1) : MUTE, borderWidth: 0.5, borderDashArray: [2, 2] });
      for (const deco of decos) {
        const dr = decorationRect(fz, deco);
        page.drawRectangle({ x: ox + dr.x * scale, y: oy - (dr.y + dr.h) * scale, width: dr.w * scale, height: dr.h * scale, color: rgb(0.85, 0.1, 0.1), opacity: 0.18, borderColor: rgb(0.85, 0.1, 0.1), borderWidth: 0.7 });
        text(`${deco.widthMm} x ${deco.heightMm}${deco.rotationDeg ? ` @ ${deco.rotationDeg} deg` : ""}`, ox + dr.x * scale + 1, oy - (dr.y + dr.h) * scale - 7, 5.5, bold, rgb(0.7, 0.05, 0.05));
      }
    }
  });
  y -= Math.ceil(views.length / 2) * (boxH + 40);
  para("Dashed boxes show the maximum decoration area per zone; red boxes show the specified decoration size. Sketches are size M, not to scale for grading.", 8, MUTE);

  // ---- Page 3: decoration + artwork
  newPage("Decoration & original artwork");
  if (!pack.decorations.length) para("No decoration specified for this version.");
  for (const d of pack.decorations) {
    ensure(80, "Decoration & original artwork");
    text(d.zone, M, y, 10, bold); y -= 14;
    para(`${d.what}  |  Method: ${d.method}  |  Size: ${d.sizeMm} (zone max ${d.maxMm})  |  Colour: ${d.colour}`, 9);
    para(`Placement: ${d.placement}`, 9);
    if (d.artwork) {
      para(`Original file: ${d.artwork.filename} (${d.artwork.mime}, ${Math.ceil(d.artwork.bytes / 1024)} KB)`, 9);
      para(`Download: ${opts.baseUrl}${d.artwork.url}`, 8.5, rgb(0.1, 0.25, 0.75));
      para(`SHA-256: ${d.artwork.sha256}`, 7, MUTE);
    }
    y -= 8;
  }
  para("Always produce from the original artwork files linked above, never from a screenshot of the 3D preview.", 8, MUTE);

  if (pack.roster.length) {
    newPage("Team sheet (names & numbers)");
    para(pack.rosterNote, 8.5, MUTE);
    // Standard PDF fonts cannot print every letter: flag those lines instead of passing off a "?" as the spelling.
    const unprintable = (s: string) => pdfSafe(s) !== s.replace(/\s+/g, " ");
    if (pack.roster.some((r) => unprintable(r.name))) para("Lines marked * contain letters this PDF cannot print (shown as ?). Take the exact spelling from the web tech pack, not from this page:", 8.5, rgb(0.7, 0.05, 0.05));
    if (pack.roster.some((r) => unprintable(r.name))) para(`${opts.baseUrl}${pack.header.webPath}`, 8.5, rgb(0.1, 0.25, 0.75));
    table(
      [{ label: "#", w: 30 }, { label: "NAME", w: 250 }, { label: "NUMBER", w: 80 }, { label: "SIZE", w: 70 }, { label: "QTY", w: A4[0] - M * 2 - 430 }],
      pack.roster.map((r, i) => [`${i + 1}${unprintable(r.name) ? " *" : ""}`, r.name, r.number, r.size, String(r.qty)]),
      "Team sheet",
    );
  }

  // ---- Page 4: size chart + checklist
  newPage(`Size chart (${opts.unit}) & export checklist`);
  const firstW = 170;
  const tolW = 50;
  const cw = (A4[0] - M * 2 - firstW - tolW) / pack.sizeColumns.length;
  const sizeKeys = Object.keys(pack.sizeChart[0]?.values ?? {});
  table(
    [{ label: `MEASUREMENT (${opts.unit.toUpperCase()})`, w: firstW }, ...pack.sizeColumns.map((s) => ({ label: s, w: cw })), { label: "TOL +/-", w: tolW }],
    pack.sizeChart.map((r) => [r.label, ...sizeKeys.map((k) => formatMeasure(r.values[k as keyof typeof r.values] ?? 0, opts.unit)), formatMeasure(r.toleranceCm, opts.unit)]),
    "Size chart",
  );
  heading("Packaging & export checklist");
  for (const item of pack.checklist) {
    ensure(30, "Packaging & export checklist");
    page.drawRectangle({ x: M, y: y - 1, width: 8, height: 8, borderColor: INK, borderWidth: 0.7 });
    para(item, 9, INK, 16);
    y -= 3;
  }
  y -= 6;
  para(`Duty and VAT: ${LEDGER_DISCLAIMER}.`, 8, MUTE);
  return pdf.save();
}
