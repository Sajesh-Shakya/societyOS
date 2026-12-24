"use client";

import { useState } from "react";
import Link from "next/link";
import { ConfidenceBadge } from "@/components/ui/badges";
import type { Confidence } from "@/domain/rules/types";

interface Row {
  id: string;
  title: string;
  system: string;
  summary: string;
  timing: string;
  confidence: Confidence;
}
interface Group {
  area: string;
  label: string;
  processes: Row[];
}

export function ProcessDirectory({ groups }: { groups: Group[] }) {
  const [query, setQuery] = useState("");
  const [area, setArea] = useState<string | null>(null);
  const q = query.trim().toLowerCase();
  const shown = groups
    .filter((g) => !area || g.area === area)
    .map((g) => ({
      ...g,
      processes: q ? g.processes.filter((p) => `${p.title} ${p.system} ${p.summary} ${p.timing}`.toLowerCase().includes(q)) : g.processes,
    }))
    .filter((g) => g.processes.length > 0);
  const count = shown.reduce((n, g) => n + g.processes.length, 0);

  return (
    <div className="mt-3 sm:mt-4">
      <div className="tile flex flex-col gap-4 lg:flex-row lg:items-center">
        <div className="lg:w-80">
          <label htmlFor="process-search" className="sr-only">Search processes</label>
          <input
            id="process-search"
            type="search"
            className="field"
            placeholder="Search, e.g. room booking"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div role="group" aria-label="Filter by area" className="flex flex-wrap gap-2">
          <button type="button" aria-pressed={area === null} className={area === null ? "chip-on" : "chip"} onClick={() => setArea(null)}>
            All
          </button>
          {groups.map((g) => (
            <button key={g.area} type="button" aria-pressed={area === g.area} className={area === g.area ? "chip-on" : "chip"} onClick={() => setArea(g.area)}>
              {g.label}
            </button>
          ))}
        </div>
        <p className="text-sm text-mute lg:ml-auto" role="status">
          {count} {count === 1 ? "process" : "processes"}
        </p>
      </div>

      {shown.length === 0 ? (
        <p className="tile mt-3 break-words [overflow-wrap:anywhere] sm:mt-4">
          No process matches &ldquo;{query}&rdquo;.{" "}
          <button type="button" className="font-semibold text-accent underline underline-offset-4" onClick={() => { setQuery(""); setArea(null); }}>
            Show all processes
          </button>
        </p>
      ) : null}

      {shown.map(({ area: id, label, processes }) => (
        <section key={id} aria-labelledby={`area-${id}`} className="mt-8">
          <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 px-1">
            <h2 id={`area-${id}`} className="tile-title text-2xl">{label}</h2>
            {id === "money" ? (
              <Link href="/money" className="text-accent underline decoration-accent/40 underline-offset-4 hover:decoration-accent">
                Money helper: how to pay, who approves, when it is paid
              </Link>
            ) : null}
          </div>
          <ul className="bento mt-3 sm:grid-cols-2 lg:grid-cols-3">
            {processes.map((p) => (
              <li key={p.id} className="tile flex flex-col">
                <Link href={`/processes/${p.id}`} className="tile-title underline decoration-ink/25 underline-offset-4 hover:decoration-ink">
                  {p.title}
                </Link>
                <p className="mt-2 text-[15px] leading-relaxed">{p.summary}</p>
                <p className="mt-auto pt-4 text-sm text-mute">
                  <span className="font-semibold text-ink">{p.system}</span> · {p.timing}
                </p>
                {p.confidence === "policy-check" ? <p className="mt-2"><ConfidenceBadge confidence="policy-check" /></p> : null}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
