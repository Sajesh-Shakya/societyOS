import { adapters } from "@/modules/merch/adapters";
import { HttpError, json, readJson, route } from "@/modules/merch/server/http";
import { rateLimit } from "@/modules/merch/server/ratelimit";

export const runtime = "nodejs";

export const POST = route(async (req: Request) => {
  await rateLimit("admin-login", 5);
  const auth = adapters().auth;
  if (!auth.configured()) throw new HttpError(503, "Set MERCH_ADMIN_PASSCODE to enable the admin area");
  const { passcode } = (await readJson(req)) as { passcode?: unknown };
  if (!(await auth.signIn(String(passcode ?? "")))) throw new HttpError(401, "Wrong passcode");
  return json({ ok: true });
});

export const DELETE = route(async () => {
  await adapters().auth.signOut();
  return json({ ok: true });
});
