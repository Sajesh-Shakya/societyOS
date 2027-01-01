"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Toaster } from "sonner";
import { clubPath } from "@/modules/attendance/lib/club-path";

interface TabItem {
  href: string;
  label: string;
  badge?: number;
  badgeTone?: "stop" | "mute";
}

export function AttendanceShell({
  societyId,
  societyName,
  universityId,
  failedChaseCount = 0,
  openConflictCount = 0,
  children,
}: {
  societyId: string;
  societyName: string;
  universityId: string;
  failedChaseCount?: number;
  openConflictCount?: number;
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  const tabs: TabItem[] = [
    { href: clubPath(societyId, "/sessions"), label: "Sessions" },
    { href: clubPath(societyId, "/admin/unpaid"), label: "Unpaid" },
    {
      href: clubPath(societyId, "/admin/chase-inbox"),
      label: "Chase inbox",
      badge: failedChaseCount,
      badgeTone: "stop",
    },
    { href: clubPath(societyId, "/admin/purchases"), label: "Purchases" },
    { href: clubPath(societyId, "/admin/products"), label: "Products" },
    { href: clubPath(societyId, "/admin/dashboard"), label: "Dashboard" },
    {
      href: clubPath(societyId, "/admin/people-review"),
      label: "People review",
      badge: openConflictCount,
      badgeTone: "mute",
    },
  ];

  return (
    <div data-union={universityId} className="page py-8 sm:py-10">
      <Toaster position="bottom-right" />
      <nav aria-label="Breadcrumb" className="text-sm">
        <Link href={`/app/s/${societyId}`} className="link">
          {societyName}
        </Link>
      </nav>
      <div className="mt-3 flex flex-wrap items-baseline justify-between gap-4">
        <h1 className="page-title">Attendance &amp; payments</h1>
        <Link href={`/app/s/${societyId}/board`} className="btn-quiet">
          Open board
        </Link>
      </div>

      <nav aria-label="Attendance sections" className="tabs mt-6">
        {tabs.map((tab) => {
          const active = pathname === tab.href || pathname.startsWith(`${tab.href}/`);
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={active ? "page" : undefined}
              className="tab gap-2"
            >
              {tab.label}
              {tab.badge && tab.badge > 0 ? (
                <span
                  className={
                    tab.badgeTone === "stop"
                      ? "pill border-stop-line bg-stop-soft py-0 text-xs text-stop"
                      : "pill border-line bg-wash py-0 text-xs text-mute"
                  }
                >
                  {tab.badge}
                </span>
              ) : null}
            </Link>
          );
        })}
      </nav>

      <div className="mt-6">{children}</div>
    </div>
  );
}
