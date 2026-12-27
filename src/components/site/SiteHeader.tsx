import Link from "next/link";
import { Logo } from "./Logo";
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
    <header className="no-print border-b border-line bg-card">
      <div className="page flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
        <Link href="/" className="rounded" aria-label="SocOS home">
          <Logo />
        </Link>
        <nav aria-label="Main" className="order-3 -mx-1 flex w-full flex-wrap items-center gap-x-0.5 md:order-none md:gap-1 md:mx-0 md:w-auto">
          {NAV.map(([href, label]) => (
            <Link key={href} href={href} className="whitespace-nowrap rounded px-2 py-2 text-sm font-medium text-mute hover:bg-wash hover:text-ink md:px-3">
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
