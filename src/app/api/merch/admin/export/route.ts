import { getCampaignById } from "@/modules/merch/server/campaigns";
import { reconciliationCsv, unionCostSummaryCsv } from "@/modules/merch/server/exports";
import { download, HttpError, requireAdmin, route } from "@/modules/merch/server/http";

export const runtime = "nodejs";

export const GET = route(async (req: Request) => {
  await requireAdmin();
  const url = new URL(req.url);
  if (url.searchParams.get("kind") === "union") {
    const campaign = await getCampaignById(url.searchParams.get("campaign") ?? "");
    if (!campaign) throw new HttpError(404, "Campaign not found");
    return download(await unionCostSummaryCsv(campaign), "text/csv; charset=utf-8", `society-union-cost-summary-${campaign.slug}.csv`);
  }
  return download(await reconciliationCsv(), "text/csv; charset=utf-8", "merch-reconciliation.csv");
});
