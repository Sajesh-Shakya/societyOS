import { placeOrder } from "@/modules/merch/server/campaigns";
import { json, readJson, route } from "@/modules/merch/server/http";
import { rateLimit } from "@/modules/merch/server/ratelimit";

export const runtime = "nodejs";

export const POST = route(async (req: Request, ctx: { params: Promise<{ slug: string }> }) => {
  await rateLimit("order", 10);
  // The body carries size, quantity and personalisation only. Prices come from the database.
  const { url } = await placeOrder((await ctx.params).slug, await readJson(req));
  return json({ url }, 201);
});
