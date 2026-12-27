import { formatLongDate } from "@/domain/rules/presets";

interface Mark {
  id: string;
  title: string;
  dueDate: string | null;
  done?: boolean;
}

const DAY = 86_400_000;
const days = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);
const short = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** A strip from today to the event day with each submission's last safe day marked on it. */
export function DeadlineRunway({ today, eventDate, marks, onDark = false }: { today: string; eventDate: string | null; marks: Mark[]; onDark?: boolean }) {
  const dated = marks.filter((m): m is Mark & { dueDate: string } => m.dueDate !== null);
  if (!eventDate || dated.length === 0) return null;
  const start = [today, ...dated.map((m) => m.dueDate)].sort()[0];
  const span = Math.max(1, days(start, eventDate));
  const pct = (iso: string) => Math.min(100, Math.max(0, (days(start, iso) / span) * 100));
  const track = onDark ? "bg-white/20" : "bg-ink/10";
  const sub = onDark ? "text-white/70" : "text-mute";

  return (
    <div>
      <div className={`relative h-3 rounded-full ${track}`} aria-hidden>
        <div className="absolute inset-y-0 left-0 rounded-full bg-accent/50" style={{ width: `${pct(today)}%` }} />
        {/* Unfinished marks are drawn last so a finished one on the same day never covers them. */}
          {[...dated].sort((a, b) => Number(!!b.done) - Number(!!a.done)).map((m) => (
          <span
            key={m.id}
            className={`absolute top-1/2 h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] ${onDark ? "border-tile-ink" : "border-card"} ${
              m.done ? "bg-go" : m.dueDate < today ? "bg-stop" : "bg-accent"
            }`}
            style={{ left: `${pct(m.dueDate)}%` }}
          />
        ))}
      </div>
      <div className={`mt-2 flex justify-between text-xs font-medium ${sub}`} aria-hidden>
        <span>{start === today ? "Today" : short(start)}</span>
        <span>Event {short(eventDate)}</span>
      </div>
      <p className="sr-only">
        {dated.map((m) => (m.done ? `${m.title}: done` : `${m.title}: submit by ${formatLongDate(m.dueDate)}`)).join(". ")}. Event on {formatLongDate(eventDate)}.
      </p>
    </div>
  );
}
