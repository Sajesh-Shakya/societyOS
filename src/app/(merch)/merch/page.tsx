import Link from "next/link";
import { BRAND } from "@/modules/merch/config";
import { STYLES } from "@/modules/merch/domain/catalogue";
import { formatGbp } from "@/modules/merch/domain/pricing";
import { defaultDesignConfig } from "@/modules/merch/domain/schema";
import { FlatSvg } from "@/modules/merch/ui/FlatSvg";
import { btnPrimary } from "@/modules/merch/ui/shared";

export default function MerchHome() {
  return (
    <div className="mx-auto max-w-page px-4 sm:px-6 py-8 sm:py-12">
      <h1 className="max-w-2xl text-3xl font-serif font-medium tracking-tight sm:text-5xl">Society merch, designed in 3D and made in small batches.</h1>
      <p className="mt-4 max-w-xl text-base text-mute">{BRAND.tagline} Batches start at 20 pieces. Nobody pays for stock that never sells.</p>
      <Link href="/merch/studio" className={`${btnPrimary} mt-6`}>Open the studio</Link>
      <h2 className="mt-12 text-lg font-semibold">Pick a style</h2>
      <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {STYLES.map((s) => (
          <li key={s.id}>
            <Link href={`/merch/studio?style=${s.id}`} className="block rounded-[4px] border border-line bg-card p-3 transition hover:bg-wash">
              <FlatSvg config={defaultDesignConfig(s.id)} view="front" className="h-36 w-full" />
              <span className="mt-2 block text-sm font-semibold">{s.name}</span>
              <span className="block text-xs text-mute">from {formatGbp(s.priceTiers[s.priceTiers.length - 1].retailPence)} · MOQ {s.moq.min}</span>
            </Link>
          </li>
        ))}
      </ul>
      <ol className="mt-12 grid gap-4 text-sm sm:grid-cols-3">
        {[
          ["1. Design", "Colour every panel, place logos and names, pick fabric weight. Save a versioned spec and share the link."],
          ["2. Fill the batch", "Members order and pay on a group-buy page. The price drops as the batch grows past each break."],
          ["3. We make it", "A Sialkot factory gets a full tech pack, samples first, and is paid 50% on deposit and 50% after QC."],
        ].map(([t, d]) => (
          <li key={t} className="rounded-[4px] border border-line bg-card p-4"><strong className="block">{t}</strong><span className="text-mute">{d}</span></li>
        ))}
      </ol>
    </div>
  );
}
