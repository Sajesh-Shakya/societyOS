import { merchConfig } from "@/modules/merch/config";
import { download, HttpError, route } from "@/modules/merch/server/http";
import { loadTechPack } from "@/modules/merch/server/techpack";
import { renderTechPackPdf } from "@/modules/merch/server/techpack-pdf";

export const runtime = "nodejs";

export const GET = route(async (req: Request, ctx: { params: Promise<{ slug: string }> }) => {
  const url = new URL(req.url);
  const pack = await loadTechPack((await ctx.params).slug, Number(url.searchParams.get("v")) || undefined);
  if (!pack) throw new HttpError(404, "Design not found");
  const unit = url.searchParams.get("unit") === "in" ? "in" : pack.config.sizeChart.unit;
  const pdf = await renderTechPackPdf(pack, { unit: url.searchParams.get("unit") === "cm" ? "cm" : unit, baseUrl: merchConfig.baseUrl() });
  return download(pdf, "application/pdf", `techpack-${pack.header.styleRef}-v${pack.header.version}.pdf`, url.searchParams.get("download") ? "attachment" : "inline");
});
