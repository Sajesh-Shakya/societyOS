import type { Metadata } from "next";
import Link from "next/link";
import { BRAND } from "@/modules/merch/config";

export const metadata: Metadata = { title: { default: BRAND.name, template: `%s · ${BRAND.name}` }, description: BRAND.tagline };

/** Merch sub-navigation, shown under the site header from the root layout. */
export default function MerchLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <nav aria-label="Merch" className="no-print border-b border-line bg-wash/60">
        <div className="mx-auto flex max-w-page items-center gap-1 px-4 text-sm font-medium sm:px-6">
          <Link href="/merch" className="mr-auto flex min-h-11 items-center font-serif text-lg font-semibold tracking-tight">{BRAND.name}</Link>
          <Link href="/merch/studio" className="flex min-h-11 items-center rounded-[3px] px-2 hover:underline">Studio</Link>
          <Link href="/merch/admin" className="flex min-h-11 items-center rounded-[3px] px-2 text-mute hover:underline">Admin</Link>
        </div>
      </nav>
      {children}
    </>
  );
}
