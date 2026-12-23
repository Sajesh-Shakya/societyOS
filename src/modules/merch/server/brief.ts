import { adapters } from "../adapters";
import type { DispatchResult } from "../adapters/supplierDispatch";
import { BRAND, merchConfig } from "../config";
import { buildBrief } from "../domain/brief";
import { CATALOGUE } from "../domain/catalogue";
import { METHODS } from "../domain/decoration";
import type { DesignConfig } from "../domain/schema";
import { sizeBreakdownText } from "./exports";
import type { CampaignRow } from "./types";

export interface SupplierBundle { text: string; emailSubject: string; techPackUrl: string; artworkUrls: string[]; csvUrl: string | null; links: DispatchResult["links"] }

/** Everything a factory merchandiser needs in one message: tech pack, originals, size split and portal link. */
export async function supplierBundle(config: DesignConfig, design: { slug: string; version: number }, opts: { campaign?: CampaignRow; token?: string; label?: string } = {}): Promise<SupplierBundle> {
  const base = merchConfig.baseUrl();
  const style = CATALOGUE[config.styleId];
  const techPackUrl = `${base}/api/merch/designs/${design.slug}/techpack?v=${design.version}`;
  const artworkUrls = [...new Set(config.decorations.flatMap((d) => (d.artworkId ? [`${base}/api/merch/artwork/${d.artworkId}`] : [])))];
  const portalUrl = opts.token ? `${base}/merch/supplier/${opts.token}` : null;
  const csvUrl = opts.campaign && opts.token ? `${base}/api/merch/campaigns/${opts.campaign.slug}/sizes?token=${opts.token}` : null;
  const split = opts.campaign ? await sizeBreakdownText(opts.campaign) : "";
  const brief = buildBrief({
    designName: config.name, styleName: style.name, version: design.version, quantity: null, moq: opts.campaign?.moq ?? style.moq.default,
    sizeBreakdown: split || null, fabric: `${config.fabric.composition}${config.fabric.gsm ? `, ${config.fabric.gsm} GSM` : ""}`,
    decorations: config.decorations.map((d) => `${style.zones.find((z) => z.id === d.zoneId)?.label}: ${d.kind !== "text" ? "logo" : d.personalise === "none" ? `"${d.text}"` : `individual ${d.personalise} per garment (${config.roster.length ? "team sheet in tech pack" : "list to follow with the order"})`}, ${METHODS[d.method].label}, ${d.widthMm} x ${d.heightMm} mm`),
    techPackUrl, csvUrl, artworkUrls, portalUrl, poReference: opts.campaign?.po_reference ?? null, buyerName: BRAND.merchantOfRecord,
  });
  const dispatched = await adapters().supplierDispatch.dispatch({
    supplierLabel: opts.label ?? "Supplier", portalUrl: portalUrl ?? "", whatsappText: brief.whatsapp, emailSubject: brief.emailSubject, emailBody: brief.emailBody,
  });
  return { text: brief.whatsapp, emailSubject: brief.emailSubject, techPackUrl, artworkUrls, csvUrl, links: dispatched.links };
}
