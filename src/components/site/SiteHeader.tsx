import Link from "next/link";
import { SignInLink } from "./SignInLink";

export function SiteHeader() {
  return (
    <header className="no-print border-b border-line bg-paper">
      <div className="mx-auto flex max-w-page items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <Link href="/" className="flex items-baseline gap-2 rounded-[3px]">
          <span className="font-serif text-[22px] font-semibold leading-none tracking-tight">Society OS</span>
          <span className="hidden text-xs text-mute sm:inline">approval autopilot</span>
        </Link>
        <nav aria-label="Main" className="flex items-center gap-1 sm:gap-3">
          <Link href="/#how-it-works" className="hidden rounded-[3px] px-2 py-2 text-sm font-medium text-ink hover:underline sm:inline">
            How it works
          </Link>
          <Link href="/#rules" className="hidden rounded-[3px] px-2 py-2 text-sm font-medium text-ink hover:underline sm:inline">
            Rules covered
          </Link>
          <Link href="/processes" className="rounded-[3px] px-2 py-2 text-sm font-medium text-ink hover:underline">
            <span className="sm:hidden">Processes</span>
            <span className="hidden sm:inline">Union processes</span>
          </Link>
          <Link href="/merch" className="rounded-[3px] px-2 py-2 text-sm font-medium text-ink hover:underline">
            Merch
          </Link>
          <SignInLink />
          <Link href="/sandbox" className="btn-primary min-h-10 px-3 py-1.5 text-sm">
            Try the sandbox
          </Link>
        </nav>
      </div>
    </header>
  );
}
