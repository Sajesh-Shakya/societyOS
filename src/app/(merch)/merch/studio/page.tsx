import type { Metadata } from "next";
import { getStyle } from "@/modules/merch/domain/catalogue";
import { loadDesign } from "@/modules/merch/server/designs";
import { Studio } from "@/modules/merch/ui/Studio";

export const metadata: Metadata = { title: "Studio" };
export const dynamic = "force-dynamic";

export default async function StudioPage({ searchParams }: { searchParams: Promise<{ d?: string; style?: string; v?: string }> }) {
  const sp = await searchParams;
  const loaded = sp.d ? await loadDesign(sp.d, Number(sp.v) || undefined).catch(() => null) : null;
  return (
    <main>
      <Studio
        key={loaded?.design.slug ?? "new"}
        initial={loaded ? { config: loaded.config, slug: loaded.design.slug, version: loaded.design.latest_version } : null}
        initialStyle={getStyle(sp.style ?? "")?.id ?? "hoodie"}
      />
    </main>
  );
}
