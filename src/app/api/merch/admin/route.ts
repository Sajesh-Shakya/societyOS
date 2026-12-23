import { PIPELINE, type PipelineStatus } from "@/modules/merch/domain/status";
import { createCampaign, getCampaignById } from "@/modules/merch/server/campaigns";
import { supplierBundle } from "@/modules/merch/server/brief";
import { loadDesignVersionById } from "@/modules/merch/server/designs";
import { HttpError, json, readJson, requireAdmin, route } from "@/modules/merch/server/http";
import { acceptQuote, advancePipeline, approveQc, closeCampaign, createSupplierLink, generatePoReference, recordPayout, revokeSupplierLink } from "@/modules/merch/server/supplier";

export const runtime = "nodejs";

/** All admin mutations. Every action re-checks the admin session and reloads the campaign from the database. */
export const POST = route(async (req: Request) => {
  await requireAdmin();
  const body = (await readJson(req)) as { action?: string; campaignId?: string; data?: Record<string, unknown> };
  const data = body.data ?? {};
  if (body.action === "create_campaign") {
    const c = await createCampaign(data);
    return json({ ok: true, slug: c.slug }, 201);
  }
  if (body.action === "revoke_link") {
    await revokeSupplierLink(String(data.linkId ?? ""));
    return json({ ok: true });
  }
  const campaign = await getCampaignById(String(body.campaignId ?? ""));
  if (!campaign) throw new HttpError(404, "Campaign not found");
  switch (body.action) {
    case "create_link": {
      const { token, link } = await createSupplierLink(campaign.id, String(data.label ?? "Supplier").slice(0, 60) || "Supplier");
      // The raw token is returned once and never stored.
      const loaded = await loadDesignVersionById(campaign.design_version_id);
      const bundle = loaded ? await supplierBundle(loaded.config, { slug: loaded.design.slug, version: loaded.version.version }, { campaign, token, label: link.label }) : null;
      return json({ ok: true, token, expiresAt: link.expires_at, bundle }, 201);
    }
    case "accept_quote": await acceptQuote(campaign, String(data.updateId ?? "")); break;
    case "approve_qc": await approveQc(campaign, data.stage === "pre_dispatch" ? "pre_dispatch" : "sample"); break;
    case "generate_po": return json({ ok: true, po: await generatePoReference(campaign) });
    case "record_payout": await recordPayout(campaign, data); break;
    case "close": await closeCampaign(campaign); break;
    case "advance": {
      const to = data.to as PipelineStatus;
      if (!PIPELINE.includes(to)) throw new HttpError(400, "Unknown status");
      await advancePipeline(campaign, to, "admin");
      break;
    }
    default: throw new HttpError(400, "Unknown action");
  }
  return json({ ok: true });
});
