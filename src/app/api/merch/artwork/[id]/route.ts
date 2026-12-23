import { getArtwork, readArtwork } from "@/modules/merch/server/artwork";
import { download, HttpError, route } from "@/modules/merch/server/http";

export const runtime = "nodejs";

/**
 * Serves the original, unmodified artwork file. Always an attachment with a sandbox CSP and nosniff, so an
 * uploaded SVG can never run script in this origin. Previews load it through <img>/<image>, which do not execute SVG script.
 */
export const GET = route(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const row = await getArtwork((await ctx.params).id);
  const bytes = row ? await readArtwork(row) : null;
  if (!row || !bytes) throw new HttpError(404, "Artwork not found");
  return download(bytes, row.mime, row.original_filename);
});
