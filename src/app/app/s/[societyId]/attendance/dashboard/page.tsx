import { redirect } from "next/navigation";
import { TargetsForm } from "@/modules/attendance/components/dashboard/targets-form";
import { PendingLink } from "@/modules/attendance/components/nav/pending-link";
import { ClubNotLinkedError, requireAdmin, UnauthorizedError } from "@/modules/attendance/lib/auth/require-admin";
import { clubPath } from "@/modules/attendance/lib/club-path";
import { formatPounds, formatSessionLabel, owedRange, signupBand } from "@/modules/attendance/lib/dashboard/format";
import { getDashboard } from "@/modules/attendance/lib/dashboard/queries";

export const dynamic = "force-dynamic";

const WEEK_OPTIONS = [4, 8, 12, 26];
const BAND_CLASS = {
  green: "text-go",
  amber: "text-warn",
  red: "text-stop",
  none: "text-mute",
} as const;

export default async function AttendanceDashboardPage({
  params,
  searchParams,
}: {
  params: Promise<{ societyId: string }>;
  searchParams: Promise<{ weeks?: string | string[] }>;
}) {
  const { societyId } = await params;
  const { weeks: weeksParam } = await searchParams;
  let clubId: string;
  try {
    ({ clubId } = await requireAdmin(societyId));
  } catch (error) {
    if (error instanceof ClubNotLinkedError) redirect(`/app/s/${societyId}/attendance`);
    if (error instanceof UnauthorizedError) redirect(`/login?next=${encodeURIComponent(`/app/s/${societyId}/attendance/dashboard`)}`);
    throw error;
  }

  const requested = Number(Array.isArray(weeksParam) ? weeksParam[0] : weeksParam);
  const weeks = WEEK_OPTIONS.includes(requested) ? requested : 8;
  const end = new Date();
  const start = new Date(end.getTime() - weeks * 7 * 24 * 60 * 60 * 1000);

  const d = await getDashboard(clubId, { start, end });
  const { signupTarget, signupMin } = d.targets;
  const band = signupBand(d.averageSignups, signupTarget, signupMin);
  const range = owedRange(d.owed.sessions, d.singleSessionPrices);
  const chartRows = [...d.signups].reverse();
  const maxBar = Math.max(signupTarget, ...d.signups.map((s) => s.signups), 1);

  return (
    <div className="max-w-task space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-mute">Signups, revenue, and unpaid sessions over the selected window.</p>
        <div className="flex gap-2 text-sm">
          {WEEK_OPTIONS.map((w) => (
            <PendingLink
              key={w}
              href={clubPath(societyId, `/admin/dashboard?weeks=${w}`)}
              className={w === weeks ? "chip-on" : "chip"}
            >
              {w}w
            </PendingLink>
          ))}
        </div>
      </div>

      <section className="rounded-sheet border border-line bg-card p-5">
        <h2 className="section-title">Signups per session</h2>
        <p className={`num mt-2 text-3xl font-semibold ${BAND_CLASS[band]}`}>
          {d.averageSignups === null ? "–" : d.averageSignups.toFixed(1)}
        </p>
        <p className="text-sm text-mute">
          average over the last {weeks} weeks · target {signupTarget} / minimum {signupMin}
          {d.averageAttended !== null ? ` · ${d.averageAttended.toFixed(1)} attended on average` : ""}
        </p>
        {d.signups.length === 0 ? (
          <p className="mt-4 text-sm text-mute">No sessions in this range.</p>
        ) : (
          <ul className="mt-4 max-h-96 space-y-1.5 overflow-y-auto">
            {chartRows.map((s) => (
              <li key={s.sessionId} className="flex items-center gap-3 text-xs" title={s.title}>
                <span className="num w-32 shrink-0 text-mute">{formatSessionLabel(s.startsAt)}</span>
                <div className="relative h-4 flex-1 rounded bg-wash">
                  <div className="h-4 rounded bg-accent" style={{ width: `${(s.signups / maxBar) * 100}%` }} />
                  <div className="absolute inset-y-0 w-px bg-ink" style={{ left: `${(signupTarget / maxBar) * 100}%` }} />
                </div>
                <span className="num w-8 text-right text-ink">{s.signups}</span>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-4">
          <TargetsForm clubSlug={societyId} signupTarget={signupTarget} signupMin={signupMin} />
        </div>
      </section>

      <section className="rounded-sheet border border-line bg-card p-5">
        <h2 className="section-title">Revenue</h2>
        <p className="num mt-2 text-3xl font-semibold text-ink">{formatPounds(d.totalRevenuePence)}</p>
        {d.unpricedPurchases > 0 ? (
          <p className="text-sm text-mute">
            {d.unpricedPurchases} purchases have no price —{" "}
            <PendingLink href={clubPath(societyId, "/admin/products")} className="link">
              set prices
            </PendingLink>
          </p>
        ) : null}
        {d.revenue.length > 0 ? (
          <table className="table mt-4">
            <tbody>
              {d.revenue.map((r) => (
                <tr key={r.productId}>
                  <td>{r.productName}</td>
                  <td className="num text-right text-mute">{r.purchases} sold</td>
                  <td className="num text-right">{formatPounds(r.revenuePence)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
      </section>

      <section className="rounded-sheet border border-line bg-card p-5">
        <h2 className="section-title">Money owed</h2>
        <p className="mt-2 text-sm text-ink">
          <span className="num">{d.owed.sessions}</span> unpaid sessions across <span className="num">{d.owed.people}</span> people
          {range ? `, worth ${formatPounds(range.lowPence)} to ${formatPounds(range.highPence)}` : ""}
        </p>
        <p className="mt-1 text-xs text-mute">
          By age of oldest unpaid session: 0–14 days {d.owed.buckets.d0_14} · 15–30 days {d.owed.buckets.d15_30} · 31+ days {d.owed.buckets.d31plus} people
        </p>
      </section>
    </div>
  );
}
