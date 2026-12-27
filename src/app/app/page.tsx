import Link from "next/link";
import { createSocietyAction } from "@/app/app/actions";
import { CreateSocietyForm } from "@/components/workspace/forms";
import { getRulebook } from "@/domain/rules/registry";
import { requireSession } from "@/server/db/session";
import { listSocieties } from "@/server/store/workspace";

export default async function WorkspaceHome() {
  const session = await requireSession("/app");
  const societies = await listSocieties(session);
  return (
    <div className="mx-auto max-w-page px-4 py-8 sm:px-6 sm:py-12">
      <h1 className="font-display text-3xl font-medium tracking-tight sm:text-4xl">Your societies</h1>
      <div className="mt-8 grid gap-10 lg:grid-cols-[1fr_24rem]">
        <section aria-label="Societies you belong to">
          {societies.length === 0 ? (
            <p className="max-w-prose leading-relaxed text-mute">
              You are not in a society yet. Create one here, or ask an owner to invite this email address.
            </p>
          ) : (
            <ul className="divide-y divide-line border-y border-line">
              {societies.map((s) => (
                <li key={s.id}>
                  <Link href={`/app/s/${s.id}`} className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3 hover:bg-wash">
                    <span className="font-semibold">{s.name}</span>
                    <span className="text-sm text-mute">{getRulebook(s.universityId)?.shortName ?? s.universityId} · {s.role}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section aria-labelledby="new-society" className="card self-start p-4 sm:p-6">
          <h2 id="new-society" className="font-display text-xl font-medium">Create a society</h2>
          <div className="mt-4"><CreateSocietyForm action={createSocietyAction} /></div>
        </section>
      </div>
    </div>
  );
}
