import Link from "next/link";
import { BRAND } from "@/modules/merch/config";
import { STYLES } from "@/modules/merch/domain/catalogue";
import { formatGbp } from "@/modules/merch/domain/pricing";
import { defaultDesignConfig } from "@/modules/merch/domain/schema";
import { FlatSvg } from "@/modules/merch/ui/FlatSvg";
import { btnPrimary } from "@/modules/merch/ui/shared";

export default function MerchHome() {
  const steps = [
    ["Design", "Colour every panel, place logos and names, pick fabric weight. Save a versioned spec and share the link."],
    ["Fill the batch", "Members order and pay on a group-buy page. The price drops as the batch grows past each break."],
    ["We make it", "A Sialkot factory gets a full tech pack, samples first, and is paid 50% on deposit and 50% after QC."],
  ];
  const hero = STYLES[0];
  return (
    <div className="page py-3 sm:py-4">
      <section className="bento lg:grid-cols-12">
        <div className="tile flex flex-col justify-between lg:col-span-7 lg:p-10">
          <div>
            <h1 className="font-display text-[2.25rem] font-semibold leading-[1.04] tracking-tight sm:text-5xl">Society merch, designed in 3D and made in small batches.</h1>
            <p className="mt-4 max-w-xl text-lg text-mute">{BRAND.tagline} Batches start at 20 pieces. Nobody pays for stock that never sells.</p>
          </div>
          <Link href="/merch/studio" className={`${btnPrimary} mt-8 self-start px-6`}>Open the studio</Link>
        </div>
        <Link href={`/merch/studio?style=${hero.id}`} className="tile-lilac flex flex-col lg:col-span-5" aria-label={`Start with the ${hero.name}`}>
          <FlatSvg config={defaultDesignConfig(hero.id)} view="front" className="h-56 w-full flex-1 sm:h-72" />
          <span className="tile-title mt-3 block">{hero.name}</span>
          <span className="block text-sm">from {formatGbp(hero.priceTiers[hero.priceTiers.length - 1].retailPence)} · MOQ {hero.moq.min}</span>
        </Link>
      </section>

      <ol className="bento mt-3 sm:mt-4 sm:grid-cols-3">
        {steps.map(([t, d], i) => (
          <li key={t} className={["tile-sky", "tile-peach", "tile-lime"][i]}>
            <span className="figure block" aria-hidden>{i + 1}</span>
            <strong className="mt-3 block text-lg">{t}</strong>
            <span className="mt-1 block text-[15px] leading-relaxed">{d}</span>
          </li>
        ))}
      </ol>

      <h2 className="tile-title mt-8 px-1 text-2xl">Pick a style</h2>
      <ul className="bento mt-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-4">
        {STYLES.map((s) => (
          <li key={s.id}>
            <Link href={`/merch/studio?style=${s.id}`} className="tile block h-full transition-colors hover:bg-accent-soft">
              <FlatSvg config={defaultDesignConfig(s.id)} view="front" className="h-36 w-full" />
              <span className="mt-3 block font-semibold">{s.name}</span>
              <span className="block text-sm text-mute">from {formatGbp(s.priceTiers[s.priceTiers.length - 1].retailPence)} · MOQ {s.moq.min}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
