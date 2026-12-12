import { buildIcs } from "@/lib/ics";
import { loadPlan } from "@/lib/store";

export const runtime = "nodejs";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });
  const bundle = await loadPlan(id);
  if (!bundle) return new Response("Not found", { status: 404 });
  return new Response(buildIcs(bundle.plan), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="society-deadlines-${id.slice(0, 8)}.ics"`,
    },
  });
}
