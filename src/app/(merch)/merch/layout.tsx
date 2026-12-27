import type { Metadata } from "next";
import Link from "next/link";
import { BRAND } from "@/modules/merch/config";

export const metadata: Metadata = { title: { default: BRAND.name, template: `%s · ${BRAND.name}` }, description: BRAND.tagline };

/** Merch sub-navigation, shown under the site header from the root layout. */
export default function MerchLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <nav aria-label="Merch" className="no-print">
        <div className="page">
          <div className="flex items-center gap-1 border-b border-line py-1 text-sm font-medium">
            <Link href="/merch" className="mr-auto flex min-h-11 items-center text-lg font-semibold tracking-tight">{BRAND.name}</Link>
            <Link href="/merch/studio" className="flex min-h-11 items-center rounded px-3 hover:bg-wash">Studio</Link>
            <Link href="/merch/admin" className="flex min-h-11 items-center rounded px-3 text-mute hover:bg-wash">Admin</Link>
          </div>
        </div>
      </nav>
      {children}
    </>
  );
}
