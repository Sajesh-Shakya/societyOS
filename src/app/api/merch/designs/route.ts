import { saveDesign } from "@/modules/merch/server/designs";
import { json, readJson, route } from "@/modules/merch/server/http";
import { rateLimit } from "@/modules/merch/server/ratelimit";

export const runtime = "nodejs";

export const POST = route(async (req: Request) => {
  await rateLimit("design-save", 20);
  const body = (await readJson(req, 4_500_000)) as { slug?: string; editKey?: string; config?: unknown; previews?: { front?: unknown; back?: unknown } };
  const saved = await saveDesign({
    slug: typeof body.slug === "string" ? body.slug : undefined,
    editKey: typeof body.editKey === "string" ? body.editKey : undefined,
    config: body.config,
    previews: body.previews,
  });
  return json(saved, 201);
});
