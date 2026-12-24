import Link from "next/link";

export function SiteFooter() {
  return (
    <footer className="no-print mt-10">
      <div className="page flex flex-col gap-4 py-8 text-sm text-mute sm:flex-row sm:items-start sm:justify-between">
        <p className="max-w-prose">
          Society OS is an independent tool. It is not affiliated with or endorsed by Imperial College Union, the
          University of Exeter Students&rsquo; Guild or the Athletic Union. Always confirm requirements with your union.
        </p>
        <nav aria-label="Footer" className="flex shrink-0 gap-5">
          <Link href="/sandbox" className="underline-offset-4 hover:underline">Sandbox</Link>
          <Link href="/merch" className="underline-offset-4 hover:underline">Merch</Link>
          <Link href="/privacy" className="underline-offset-4 hover:underline">Privacy</Link>
          <Link href="/terms" className="underline-offset-4 hover:underline">Terms</Link>
        </nav>
      </div>
    </footer>
  );
}
