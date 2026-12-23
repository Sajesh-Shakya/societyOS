import { PIPELINE, type PipelineStatus } from "@/modules/merch/domain/status";
import { HttpError, json, readJson, route } from "@/modules/merch/server/http";
import { rateLimit } from "@/modules/merch/server/ratelimit";
import { addQcMedia, advancePipeline, resolveSupplierToken, setOriginProof, setTracking, submitQuote } from "@/modules/merch/server/supplier";

export const runtime = "nodejs";

export const POST = route(async (req: Request, ctx: { params: Promise<{ token: string }> }) => {
  await rateLimit("supplier", 30);
  const resolved = await resolveSupplierToken((await ctx.params).token);
  if (!resolved.ok) throw new HttpError(403, resolved.reason === "expired" ? "This link has expired. Ask the buyer for a new one." : "This link is not valid.");
  const { campaign, link } = resolved;
  const body = (await readJson(req)) as { action?: string; data?: unknown };
  switch (body.action) {
    case "quote": await submitQuote(campaign, link.id, body.data); break;
    case "qc_media": await addQcMedia(campaign, link.id, body.data); break;
    case "tracking": await setTracking(campaign, link.id, body.data); break;
    case "origin_proof": await setOriginProof(campaign, link.id, body.data); break;
    case "advance": {
      const to = (body.data as { to?: string } | undefined)?.to as PipelineStatus;
      if (!PIPELINE.includes(to)) throw new HttpError(400, "Unknown status");
      await advancePipeline(campaign, to, "supplier", link.id);
      break;
    }
    default: throw new HttpError(400, "Unknown action");
  }
  return json({ ok: true });
});
