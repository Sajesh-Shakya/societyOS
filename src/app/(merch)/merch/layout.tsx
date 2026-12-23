import type { Metadata } from "next";
import Link from "next/link";
import { BRAND } from "@/modules/merch/config";

export const metadata: Metadata = { title: { default: BRAND.name, template: `%s · ${BRAND.name}` }, description: BRAND.tagline };

/** Merch-only chrome. Nested inside the host root layout, which this module does not edit. */
export default function MerchLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-[#fbfbfc]">
      <header className="border-b border-line bg-white print:hidden">
        <nav className="mx-auto flex max-w-[1400px] items-center justify-between px-3 py-2 sm:px-5" aria-label="Merch">
          <Link href="/merch" className="flex min-h-[44px] items-center text-base font-extrabold tracking-tight">{BRAND.name}</Link>
          <div className="flex items-center gap-1 text-sm font-semibold">
            <Link href="/merch/studio" className="flex min-h-[44px] items-center rounded-lg px-3 hover:bg-wash">Studio</Link>
            <Link href="/merch/admin" className="flex min-h-[44px] items-center rounded-lg px-3 text-mute hover:bg-wash">Admin</Link>
          </div>
        </nav>
      </header>
      {children}
    </div>
  );
}
