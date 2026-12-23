import { adapters } from "@/modules/merch/adapters";
import { loadDesign } from "@/modules/merch/server/designs";
import { download, HttpError, route } from "@/modules/merch/server/http";

export const runtime = "nodejs";

export const GET = route(async (req: Request, ctx: { params: Promise<{ slug: string }> }) => {
  const url = new URL(req.url);
  const loaded = await loadDesign((await ctx.params).slug, Number(url.searchParams.get("v")) || undefined);
  const path = url.searchParams.get("side") === "back" ? loaded?.version.preview_back_path : loaded?.version.preview_front_path;
  const file = path ? await adapters().storage().get(path) : null;
  if (!loaded || !file) throw new HttpError(404, "Preview not found");
  return download(file.bytes, "image/png", `${loaded.design.slug}-v${loaded.version.version}.png`, "inline");
});
