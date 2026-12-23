/** Copy-ready WhatsApp and email production brief for a factory merchandiser. Plain text only. */
export interface BriefInput {
  designName: string;
  styleName: string;
  version: number;
  quantity: number | null;
  moq: number | null;
  sizeBreakdown: string | null;
  fabric: string;
  decorations: string[];
  techPackUrl: string;
  csvUrl: string | null;
  artworkUrls: string[];
  portalUrl: string | null;
  poReference: string | null;
  buyerName: string;
}

export function buildBrief(b: BriefInput) {
  const qty = b.quantity ? `${b.quantity} pcs` : b.moq ? `approx. ${b.moq}+ pcs (final split to follow)` : "to be confirmed";
  const lines = [
    `Assalam o Alaikum, new order enquiry from ${b.buyerName} (UK).`,
    "",
    `Style: ${b.styleName} - "${b.designName}" (tech pack v${b.version})`,
    ...(b.poReference ? [`PO ref: ${b.poReference}`] : []),
    `Quantity: ${qty}`,
    ...(b.sizeBreakdown ? [`Sizes: ${b.sizeBreakdown}`] : []),
    `Fabric: ${b.fabric}`,
    ...(b.decorations.length ? ["Decoration:", ...b.decorations.map((d) => `- ${d}`)] : ["Decoration: none"]),
    "",
    `Tech pack PDF: ${b.techPackUrl}`,
    ...(b.csvUrl ? [`Size breakdown CSV: ${b.csvUrl}`] : []),
    ...(b.artworkUrls.length ? ["Original artwork files:", ...b.artworkUrls.map((u) => `- ${u}`)] : []),
    "",
    "Please quote: unit price (GBP or USD), sample fee, freight (FOB or DDP UK), sample and bulk lead times.",
    "Payment terms: 50% deposit after sample approval, 50% after pre-dispatch QC photos. Paid by Wise / SWIFT TT / Payoneer / WorldFirst.",
    "Labels: English fibre composition label required for UK sale.",
    "Origin: commercial invoice origin declaration or GSP Form A needed for UK DCTS preference.",
    ...(b.portalUrl ? ["", `Submit your quote, QC photos and tracking here (no login needed): ${b.portalUrl}`] : []),
  ];
  const text = lines.join("\n");
  return {
    whatsapp: text,
    emailSubject: `Quote request: ${b.quantity ?? b.moq ?? ""} pcs ${b.styleName} - ${b.designName}`.replace(/\s+/g, " "),
    emailBody: text,
  };
}
