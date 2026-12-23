import { ARTWORK_LIMITS, ArtworkError, storeArtwork } from "@/modules/merch/server/artwork";
import { json, route } from "@/modules/merch/server/http";
import { rateLimit } from "@/modules/merch/server/ratelimit";

export const runtime = "nodejs";

export const POST = route(async (req: Request) => {
  await rateLimit("artwork", 12);
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > ARTWORK_LIMITS.rasterBytes + 100_000) throw new ArtworkError("File is too large (max 8 MB)");
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) throw new ArtworkError("Choose a file to upload");
  if (file.size > ARTWORK_LIMITS.rasterBytes) throw new ArtworkError("File is too large (max 8 MB)");
  const row = await storeArtwork(file.name, new Uint8Array(await file.arrayBuffer()));
  return json({ id: row.id, filename: row.original_filename, mime: row.mime, bytes: row.bytes, url: `/api/merch/artwork/${row.id}` }, 201);
});
