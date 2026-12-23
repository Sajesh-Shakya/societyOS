import { completeMockPayment } from "@/modules/merch/server/campaigns";
import { json, readJson, route } from "@/modules/merch/server/http";
import { rateLimit } from "@/modules/merch/server/ratelimit";

export const runtime = "nodejs";

/** Sandbox only (MOCK_PAYMENTS). Runs the exact same paid-event handler as the Stripe webhook. */
export const POST = route(async (req: Request) => {
  await rateLimit("mock-pay", 20);
  const body = (await readJson(req)) as { orderId?: unknown; sig?: unknown };
  const done = await completeMockPayment(String(body.orderId ?? ""), String(body.sig ?? ""));
  return json(done);
});
