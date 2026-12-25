import { updateCutoffs } from "../union-updates";
import { IMPERIAL_COMMITTEE_PROCESSES } from "./imperial/committee";
import { IMPERIAL_EVENT_PROCESSES } from "./imperial/events";
import { IMPERIAL_KEY_DATES } from "./imperial/key-dates";
import { IMPERIAL_MONEY_PROCESSES } from "./imperial/money";
import { PROCESS_AREAS, type ProcessArea, type KeyDate, type ProcessDefinition } from "./types";

/** Adding a union's processes is one folder of definitions plus one line here. */
/** A process with the dated cut-offs the union has announced for it since its definition was written. */
function withAnnouncedCutoffs(process: ProcessDefinition): ProcessDefinition {
  // The activity proposal already merges them, because the event rulebook shares its list.
  const known = new Set((process.cutoffs ?? []).map((c) => `${c.from}|${c.to}|${c.dueBy}`));
  const announced = updateCutoffs(process.id).filter((c) => !known.has(`${c.from}|${c.to}|${c.dueBy}`));
  return announced.length === 0 ? process : { ...process, cutoffs: [...(process.cutoffs ?? []), ...announced] };
}

export const PROCESSES: readonly ProcessDefinition[] = [
  ...IMPERIAL_EVENT_PROCESSES,
  ...IMPERIAL_MONEY_PROCESSES,
  ...IMPERIAL_COMMITTEE_PROCESSES,
].map(withAnnouncedCutoffs);

export const PROCESS_ID = /^[a-z]+\.[a-z0-9-]{2,60}$/;

export const getProcess = (id: string): ProcessDefinition | undefined => PROCESSES.find((p) => p.id === id);

export const processesFor = (universityId: string): ProcessDefinition[] =>
  PROCESSES.filter((p) => p.universityId === universityId);

export function processesByArea(universityId: string): Array<{ area: ProcessArea; processes: ProcessDefinition[] }> {
  const all = processesFor(universityId);
  return PROCESS_AREAS.map((area) => ({ area, processes: all.filter((p) => p.area === area) })).filter((g) => g.processes.length > 0);
}

export const KEY_DATES: readonly KeyDate[] = [...IMPERIAL_KEY_DATES];

/** Key dates that have not passed, soonest first. A window counts until its last day. */
export function upcomingKeyDates(universityId: string, todayIso: string, limit?: number): KeyDate[] {
  const upcoming = KEY_DATES.filter((k) => k.universityId === universityId && (k.endDate ?? k.date) >= todayIso).sort(
    (a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id),
  );
  return limit === undefined ? upcoming : upcoming.slice(0, limit);
}

/** Every union page a process or key date cites, once each, in URL order. The source checker reads this list. */
export function citedSources(): Array<{ title: string; url: string }> {
  const byUrl = new Map<string, string>();
  for (const s of [...PROCESSES.flatMap((p) => p.sources), ...KEY_DATES.map((k) => k.source)]) if (!byUrl.has(s.url)) byUrl.set(s.url, s.title);
  return [...byUrl].map(([url, title]) => ({ title, url })).sort((a, b) => a.url.localeCompare(b.url));
}
