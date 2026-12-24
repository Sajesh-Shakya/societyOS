import Link from "next/link";
import { SignInLink } from "./SignInLink";

const NAV = [
  ["/processes", "Processes"],
  ["/money", "Money"],
  ["/year", "Year"],
  ["/email", "Email reader"],
  ["/merch", "Merch"],
] as const;

export function SiteHeader() {
  return (
    <header className="no-print bg-paper">
      <div className="page flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
        <Link href="/" className="rounded-lg font-display text-[22px] font-semibold leading-none tracking-tight">
          Society OS
        </Link>
        <nav aria-label="Main" className="order-3 -mx-1 flex w-full flex-wrap items-center gap-x-0.5 md:order-none md:gap-1 md:mx-0 md:w-auto">
          {NAV.map(([href, label]) => (
            <Link key={href} href={href} className="whitespace-nowrap rounded-full px-2 py-2 text-sm md:px-3 font-medium text-ink hover:bg-wash">
              {label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-1">
          <SignInLink />
          <Link href="/sandbox" className="btn-primary min-h-10 px-4 py-1.5 text-sm">
            Plan an event
          </Link>
        </div>
      </div>
    </header>
  );
}
