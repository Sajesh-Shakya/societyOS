import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BRAND } from "@/modules/merch/config";
import { LEDGER_DISCLAIMER } from "@/modules/merch/domain/ledger";
import { formatMeasure } from "@/modules/merch/domain/sizing";
import { LABEL_REMINDER } from "@/modules/merch/domain/techpack";
import { loadTechPack } from "@/modules/merch/server/techpack";
import { FlatSvg } from "@/modules/merch/ui/FlatSvg";
import { PrintButton } from "@/modules/merch/ui/PrintButton";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Tech pack" };

export default async function TechPackPrint({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ v?: string; unit?: string }> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const pack = await loadTechPack(slug, Number(sp.v) || undefined);
  if (!pack) notFound();
  const unit = sp.unit === "in" || sp.unit === "cm" ? sp.unit : pack.config.sizeChart.unit;
  const other = unit === "cm" ? "in" : "cm";
  const artwork = Object.fromEntries(pack.config.decorations.flatMap((d) => (d.artworkId ? [[d.artworkId, `/api/merch/artwork/${d.artworkId}`]] : [])));
  const sizeKeys = Object.keys(pack.sizeChart[0]?.values ?? {});
  const th = "border border-line bg-wash px-2 py-1 text-left text-xs font-semibold";
  const td = "border border-line px-2 py-1 text-sm";
  return (
    <div className="mx-auto max-w-[900px] bg-card px-4 py-6 print:max-w-none print:p-0">
      <div className="mb-4 flex flex-wrap gap-2 print:hidden">
        <PrintButton />
        <a className="inline-flex min-h-11 items-center rounded-[3px] border border-line px-4 text-sm font-semibold" href={`/api/merch/designs/${slug}/techpack?v=${pack.header.version}&unit=${unit}&download=1`}>Download PDF</a>
        <a className="inline-flex min-h-11 items-center rounded-[3px] border border-line px-4 text-sm font-semibold" href={`?v=${pack.header.version}&unit=${other}`}>Show in {other}</a>
      </div>
      <header className="border-b-2 border-ink pb-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-mute">{BRAND.name} · Production tech pack</p>
        <h1 className="text-2xl font-serif font-medium tracking-tight">{pack.header.designName}</h1>
        <p className="text-sm">{pack.header.styleRef} · {pack.header.styleName}{pack.header.variant ? ` / ${pack.header.variant}` : ""} · <strong>version {pack.header.version}</strong> · {pack.header.date}</p>
        <p className="text-xs text-mute">{pack.header.hsNote}</p>
      </header>

      <section className="mt-4 break-inside-avoid">
        <h2 className="text-base font-semibold">Flat sketches & placement (mm)</h2>
        <div className="mt-2 grid grid-cols-3 gap-2">
          {(["front", "back", "left"] as const).map((v) => (
            <figure key={v} className="border border-line p-1">
              <FlatSvg config={pack.config} view={v} artwork={artwork} annotate className="h-64 w-full" />
              <figcaption className="text-center text-xs font-semibold capitalize">{v === "left" ? "Side" : v}</figcaption>
            </figure>
          ))}
        </div>
      </section>

      <section className="mt-4 break-inside-avoid">
        <h2 className="text-base font-semibold">Bill of materials</h2>
        <table className="mt-2 w-full border-collapse">
          <tbody>{pack.bom.map((b, i) => <tr key={i}><th className={th}>{b.item}</th><td className={td}>{b.spec}</td></tr>)}</tbody>
        </table>
        <p className="mt-2 text-xs font-semibold">{LABEL_REMINDER}</p>
      </section>

      <section className="mt-4 break-inside-avoid">
        <h2 className="text-base font-semibold">Decoration & original artwork</h2>
        {pack.decorations.length === 0 ? <p className="text-sm text-mute">No decoration on this version.</p> : (
          <table className="mt-2 w-full border-collapse">
            <thead><tr>{["Zone", "Content", "Method", "Size", "Placement", "Original file"].map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
            <tbody>
              {pack.decorations.map((d, i) => (
                <tr key={i}>
                  <td className={td}>{d.zone}</td><td className={td}>{d.what}<br /><span className="text-xs text-mute">{d.colour}</span></td><td className={td}>{d.method}</td>
                  <td className={td}>{d.sizeMm}<br /><span className="text-xs text-mute">max {d.maxMm}</span></td><td className={td}>{d.placement}</td>
                  <td className={td}>{d.artwork ? <a className="text-accent underline" href={d.artwork.url} download>{d.artwork.filename}</a> : "n/a"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {pack.roster.length > 0 && (
        <section className="mt-4">
          <h2 className="text-base font-semibold">Team sheet (names & numbers)</h2>
          <p className="mt-1 text-xs text-mute">{pack.rosterNote}</p>
          <table className="mt-2 w-full border-collapse" data-testid="techpack-roster">
            <thead><tr>{["#", "Name", "Number", "Size", "Qty"].map((h) => <th key={h} className={th}>{h}</th>)}</tr></thead>
            <tbody>
              {pack.roster.map((r, i) => <tr key={i}><td className={td}>{i + 1}</td><td className={td}>{r.name}</td><td className={td}>{r.number}</td><td className={td}>{r.size}</td><td className={td}>{r.qty}</td></tr>)}
            </tbody>
          </table>
        </section>
      )}

      <section className="mt-4 break-inside-avoid">
        <h2 className="text-base font-semibold">Size chart ({unit})</h2>
        <div className="overflow-x-auto">
          <table className="mt-2 w-full border-collapse">
            <thead><tr><th className={th}>Measurement</th>{pack.sizeColumns.map((s) => <th key={s} className={th}>{s}</th>)}<th className={th}>Tol ±</th></tr></thead>
            <tbody>
              {pack.sizeChart.map((r) => (
                <tr key={r.key}><td className={td}>{r.label}</td>{sizeKeys.map((k) => <td key={k} className={td}>{formatMeasure(r.values[k as keyof typeof r.values] ?? 0, unit)}</td>)}<td className={td}>{formatMeasure(r.toleranceCm, unit)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mt-4 break-inside-avoid">
        <h2 className="text-base font-semibold">Packaging & export checklist</h2>
        <ul className="mt-2 space-y-1.5 text-sm">
          {pack.checklist.map((c) => <li key={c} className="flex gap-2"><span aria-hidden className="mt-0.5 inline-block h-4 w-4 shrink-0 border border-ink" />{c}</li>)}
        </ul>
        <p className="mt-3 text-xs text-mute">Duty and VAT: {LEDGER_DISCLAIMER}.</p>
      </section>
    </div>
  );
}
