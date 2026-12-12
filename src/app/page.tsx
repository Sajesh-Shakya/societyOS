"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { SOCIETIES, societiesFor, UNIVERSITIES, type UniversityEntry } from "@/lib/societies";

const initials = (name: string) => name.split(/[\s']+/).filter((w) => /^[A-Z]/.test(w)).slice(0, 2).map((w) => w[0]).join("");

/** Two steps, one screen at a time: university, then society. Only supported universities and societies can be chosen. */
export default function Select() {
  const router = useRouter();
  const [uni, setUni] = useState<UniversityEntry | null>(null);
  const [query, setQuery] = useState("");

  const list = uni ? societiesFor(uni.id).filter((s) => s.name.toLowerCase().includes(query.trim().toLowerCase())) : [];
  const row = "flex w-full items-center gap-4 rounded-2xl px-4 py-3.5 text-left transition-colors";

  return (
    <main className="mx-auto max-w-[34rem] px-5 pb-24 pt-8">
      <header className="flex items-center justify-between text-sm">
        <span className="font-medium tracking-tight">Society Ops</span>
        {uni && (
          <button onClick={() => { setUni(null); setQuery(""); }} className="text-mute underline decoration-line underline-offset-4 hover:text-ink hover:decoration-ink">
            Back
          </button>
        )}
      </header>

      {!uni ? (
        <section className="pt-20 sm:pt-28">
          <h1 className="text-[2.25rem] font-semibold leading-[1.05] tracking-[-0.035em] sm:text-5xl">Choose your university</h1>
          <ul className="mt-10 space-y-1.5">
            {UNIVERSITIES.map((u) => {
              const count = SOCIETIES.filter((s) => s.university === u.id && s.available).length;
              return (
                <li key={u.id}>
                  <button disabled={!u.supported} onClick={() => setUni(u)}
                    className={`${row} ${u.supported ? "bg-wash hover:bg-line" : "cursor-not-allowed opacity-45"}`}>
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-sm font-semibold shadow-[0_0_0_1px_#e6e8ec]" aria-hidden>{u.short.slice(0, 2).toUpperCase()}</span>
                    <span className="flex-1 font-medium">{u.label}</span>
                    <span className="text-sm text-mute">{u.supported ? `${count} societies` : "Coming soon"}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ) : (
        <section className="pt-20 sm:pt-28">
          <h1 className="text-[2.25rem] font-semibold leading-[1.05] tracking-[-0.035em] sm:text-5xl">Choose your society</h1>
          <p className="mt-3 text-mute">{uni.label}</p>
          <label className="sr-only" htmlFor="q">Search societies</label>
          <input id="q" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search" autoComplete="off"
            className="mt-8 w-full rounded-full border border-line bg-white px-5 py-3 text-[15px] placeholder:text-mute/60 focus:border-ink focus:outline-none" />
          <ul className="mt-4 space-y-1.5">
            {list.map((s) => (
              <li key={s.id}>
                <button disabled={!s.available} onClick={() => router.push(`/new/${s.id}`)}
                  className={`${row} ${s.available ? "bg-wash hover:bg-line" : "cursor-not-allowed opacity-45"}`}>
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-sm font-semibold shadow-[0_0_0_1px_#e6e8ec]" aria-hidden>{initials(s.name)}</span>
                  <span className="flex-1 font-medium">{s.name}</span>
                  <span className="text-sm text-mute">{s.available ? "" : "Coming soon"}</span>
                </button>
              </li>
            ))}
            {list.length === 0 && <li className="px-4 py-6 text-sm text-mute">No society matches &ldquo;{query}&rdquo;.</li>}
          </ul>
        </section>
      )}
    </main>
  );
}
