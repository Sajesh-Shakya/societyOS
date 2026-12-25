"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** Hidden inside the workspace, where the account bar already shows who is signed in. */
export function SignInLink() {
  const pathname = usePathname();
  if (pathname === "/app" || pathname.startsWith("/app/")) return null;
  return (
    <Link href="/app" className="rounded-full px-3 py-2 text-sm font-medium text-ink hover:bg-wash">
      Sign in
    </Link>
  );
}
