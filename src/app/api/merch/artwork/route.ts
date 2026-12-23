import { ARTWORK_LIMITS, ArtworkError, storeArtwork } from "@/modules/merch/server/artwork";
import { HttpError, json, readCapped, route } from "@/modules/merch/server/http";
import { rateLimit } from "@/modules/merch/server/ratelimit";

export const runtime = "nodejs";

export const POST = route(async (req: Request) => {
  await rateLimit("artwork", 12);
  const type = req.headers.get("content-type") ?? "";
  if (!type.startsWith("multipart/form-data")) throw new ArtworkError("Choose a file to upload");
  let body: Uint8Array;
  try {
    body = await readCapped(req, ARTWORK_LIMITS.rasterBytes + 100_000);
  } catch (e) {
    if (e instanceof HttpError && e.status === 413) throw new ArtworkError("File is too large (max 8 MB)");
    throw e;
  }
  const form = await new Response(body as BodyInit, { headers: { "content-type": type } }).formData();
  const file = form.get("file");
  if (!(file instanceof File)) throw new ArtworkError("Choose a file to upload");
  if (file.size > ARTWORK_LIMITS.rasterBytes) throw new ArtworkError("File is too large (max 8 MB)");
  const row = await storeArtwork(file.name, new Uint8Array(await file.arrayBuffer()));
  return json({ id: row.id, filename: row.original_filename, mime: row.mime, bytes: row.bytes, url: `/api/merch/artwork/${row.id}` }, 201);
});
