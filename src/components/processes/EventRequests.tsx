import Link from "next/link";
import type { EventRequests } from "@/domain/processes/event-requests";
import { getProcess } from "@/domain/processes/registry";
import type { RequestState } from "@/domain/processes/request";
import { RequestStatePill } from "./ProcessParts";

export interface TrackedRequest {
  id: string;
  state: RequestState;
}

const link = "font-semibold underline decoration-ink/30 underline-offset-4 hover:decoration-ink";

/**
 * The union requests an event needs. On a public plan each one links to its process guide. In a
 * society workspace `workspace` adds what is already tracked and a button to track the rest.
 */
export function EventRequestsList({
  plan,
  workspace,
}: {
  plan: EventRequests;
  workspace?: {
    societyId: string;
    tracked: Readonly<Record<string, TrackedRequest>>;
    /** Present for editors: a server action per process that starts tracking it for this event. */
    track?: (processId: string) => () => Promise<void>;
  };
}) {
  const row = (processId: string, detail: string) => {
    const process = getProcess(processId);
    if (!process) return null;
    const tracked = workspace?.tracked[processId];
    const track = workspace?.track?.(processId);
    return (
      <li key={processId} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3">
        <div className="min-w-0">
          {tracked && workspace ? (
            <Link href={`/app/s/${workspace.societyId}/requests/${tracked.id}`} className={link}>{process.title}</Link>
          ) : (
            <Link href={`/processes/${process.id}`} className={link}>{process.title}</Link>
          )}
          <p className="text-sm text-mute">{detail} · {process.system}</p>
        </div>
        {tracked ? (
          <RequestStatePill state={tracked.state} />
        ) : track ? (
          <form action={track}>
            <button type="submit" className="btn-secondary min-h-10 px-3 py-1.5 text-sm" aria-label={`Track ${process.title}`}>Track</button>
          </form>
        ) : null}
      </li>
    );
  };

  if (plan.needed.length === 0 && plan.optional.length === 0) return null;
  return (
    <div className="space-y-6">
      {plan.needed.length > 0 ? (
        <div>
          <h3 id="requests-needed-h" className="font-semibold">This event needs</h3>
          <ul aria-labelledby="requests-needed-h" className="mt-2 divide-y divide-line border-y border-line">
            {plan.needed.map((n) => row(n.processId, n.because.join(", ")))}
          </ul>
        </div>
      ) : (
        <p className="text-mute">Nothing extra is needed from the facts you confirmed.</p>
      )}
      {plan.optional.length > 0 ? (
        <div>
          <h3 id="requests-optional-h" className="font-semibold">Check whether it also involves</h3>
          <ul aria-labelledby="requests-optional-h" className="mt-2 divide-y divide-line border-y border-line">
            {plan.optional.map((o) => row(o.processId, o.question))}
          </ul>
        </div>
      ) : null}
      <p className="text-sm leading-relaxed text-mute">
        Society OS does not submit any of these. A committee member submits each one in the union&apos;s own system.
      </p>
    </div>
  );
}
