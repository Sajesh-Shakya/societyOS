import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CATALOGUE, designPanels } from "@/modules/merch/domain/catalogue";
import { nearestPantone } from "@/modules/merch/domain/colour";
import { METHODS } from "@/modules/merch/domain/decoration";
import { panelColour } from "@/modules/merch/domain/schema";
import { supplierBundle } from "@/modules/merch/server/brief";
import { loadDesign } from "@/modules/merch/server/designs";
import { FlatSvg } from "@/modules/merch/ui/FlatSvg";
import { btnGhost, btnPrimary, card } from "@/modules/merch/ui/shared";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Design" };

export default async function DesignPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ v?: string }> }) {
  const { slug } = await params;
  const loaded = await loadDesign(slug, Number((await searchParams).v) || undefined);
  if (!loaded) notFound();
  const { config, design, version } = loaded;
  const style = CATALOGUE[config.styleId];
  const bundle = await supplierBundle(config, { slug: design.slug, version: version.version });
  // Logos are shown from the stored original through <image>, which never executes SVG script.
  const artwork = Object.fromEntries(config.decorations.flatMap((d) => (d.artworkId ? [[d.artworkId, `/api/merch/artwork/${d.artworkId}`]] : [])));
  const q = `?v=${version.version}`;
  return (
    <div className="mx-auto max-w-page px-4 sm:px-6 py-6">
      <p className="text-xs font-semibold uppercase tracking-wide text-mute">{style.name} · version {version.version} of {design.latest_version} · saved {version.created_at.slice(0, 10)}</p>
      <h1 className="mt-1 text-2xl font-serif font-medium tracking-tight sm:text-3xl">{config.name}</h1>
      <div className="mt-4 grid grid-cols-2 gap-3">
        {(["front", "back"] as const).map((v) => (
          <figure key={v} className="rounded-[4px] border border-line bg-card p-2">
            <FlatSvg config={config} view={v} artwork={artwork} className="h-56 w-full sm:h-96" />
            <figcaption className="text-center text-xs font-semibold capitalize text-mute">{v}</figcaption>
          </figure>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <a className={btnPrimary} href={`/api/merch/designs/${design.slug}/techpack${q}&download=1`}>Download tech pack PDF</a>
        <Link className={btnGhost} href={`/merch/d/${design.slug}/techpack${q}`}>Print view</Link>
        <Link className={btnGhost} href={`/merch/studio?d=${design.slug}`}>Edit in studio</Link>
      </div>
      {loaded.versions.length > 1 && (
        <p className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-mute">Versions:</span>
          {loaded.versions.map((n) => <Link key={n} href={`/merch/d/${design.slug}?v=${n}`} className={`flex h-11 min-w-[44px] items-center justify-center rounded-[3px] border px-2 font-semibold ${n === version.version ? "border-accent bg-accent text-white" : "border-line bg-card"}`}>v{n}</Link>)}
        </p>
      )}
      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <section className={card}>
          <h2 className="text-base font-semibold">Spec</h2>
          <dl className="mt-2 space-y-1.5 text-sm">
            <div className="flex justify-between gap-3"><dt className="text-mute">Fabric</dt><dd className="text-right">{config.fabric.composition}{config.fabric.gsm ? `, ${config.fabric.gsm} GSM` : ""}</dd></div>
            {designPanels(style, config.layoutId).map((p) => {
              const hex = panelColour(config, p.id);
              return <div key={p.id} className="flex items-center justify-between gap-3"><dt className="text-mute">{p.label}</dt><dd className="flex items-center gap-2"><span className="h-4 w-4 rounded border border-line" style={{ background: hex }} />{hex} · ~{nearestPantone(hex).name}</dd></div>;
            })}
            {config.decorations.map((d) => (
              <div key={d.id} className="flex justify-between gap-3"><dt className="text-mute">{style.zones.find((z) => z.id === d.zoneId)?.label}</dt><dd className="text-right">{d.kind !== "text" ? "Logo" : d.personalise === "none" ? `"${d.text}"` : `Each person's ${d.personalise}`} · {METHODS[d.method].label} · {d.widthMm} x {d.heightMm} mm</dd></div>
            ))}
          </dl>
        </section>
        <section className={card}>
          <h2 className="text-base font-semibold">Send to a supplier</h2>
          <p className="mt-1 text-sm text-mute">One message with the tech pack and original artwork links, ready for WhatsApp or email.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {bundle.links.map((l) => <a key={l.label} className={btnGhost} href={l.href} target="_blank" rel="noreferrer">{l.label}</a>)}
          </div>
          {bundle.artworkUrls.length > 0 && (
            <ul className="mt-3 space-y-1 text-sm">
              {bundle.artworkUrls.map((u, i) => <li key={u}><a className="font-semibold text-accent underline" href={u} download>Original artwork file {i + 1}</a></li>)}
            </ul>
          )}
          <textarea readOnly rows={8} aria-label="Supplier brief" className="mt-3 w-full rounded-[3px] border border-line bg-wash p-2 font-mono text-xs" value={bundle.text} />
        </section>
      </div>
    </div>
  );
}
