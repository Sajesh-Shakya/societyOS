import { adapters } from "@/modules/merch/adapters";
import { getCampaignBySlug } from "@/modules/merch/server/campaigns";
import { sizeBreakdownCsv } from "@/modules/merch/server/exports";
import { download, HttpError, route } from "@/modules/merch/server/http";
import { resolveSupplierToken } from "@/modules/merch/server/supplier";

export const runtime = "nodejs";

/** Factory size split. Readable by an admin, or by the supplier holding a valid portal token for this campaign. */
export const GET = route(async (req: Request, ctx: { params: Promise<{ slug: string }> }) => {
  const campaign = await getCampaignBySlug((await ctx.params).slug);
  if (!campaign) throw new HttpError(404, "Not found");
  const token = new URL(req.url).searchParams.get("token");
  const viaToken = token ? await resolveSupplierToken(token) : null;
  const allowed = (viaToken?.ok && viaToken.campaign.id === campaign.id) || !!(await adapters().auth.getAdmin());
  if (!allowed) throw new HttpError(401, "Not authorised");
  return download(await sizeBreakdownCsv(campaign), "text/csv; charset=utf-8", `size-breakdown-${campaign.slug}.csv`);
});
