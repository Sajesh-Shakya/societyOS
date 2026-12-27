import Link from "next/link";
import { Logo } from "./Logo";

const COLUMNS = [
  ["Plan", [["/sandbox", "Sandbox"], ["/processes", "Union processes"], ["/year", "Year"]]],
  ["Tools", [["/money", "Money"], ["/email", "Email reader"], ["/merch", "Merch"]]],
  ["SocOS", [["/login", "Sign in"], ["/privacy", "Privacy"], ["/terms", "Terms"]]],
] as const;

export function SiteFooter() {
  return (
    <footer className="no-print border-t border-line bg-card">
      <div className="page py-10">
        <div className="grid gap-8 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div>
            <Logo />
            <p className="mt-4 max-w-prose text-sm leading-relaxed text-mute">
              SocOS is an independent tool. It is not affiliated with or endorsed by Imperial College Union, the
              University of Exeter Students&rsquo; Guild or the Athletic Union. Always confirm requirements with your union.
            </p>
          </div>
          {COLUMNS.map(([heading, links]) => (
            <nav key={heading} aria-label={heading === "SocOS" ? "Footer" : heading}>
              <p className="text-sm font-semibold">{heading}</p>
              <ul className="mt-3 space-y-2 text-sm text-mute">
                {links.map(([href, label]) => (
                  <li key={href}>
                    <Link href={href} className="underline-offset-4 hover:text-ink hover:underline">{label}</Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
      </div>
    </footer>
  );
}
