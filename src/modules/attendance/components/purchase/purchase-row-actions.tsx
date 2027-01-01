"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/modules/attendance/components/ui/button";
import { changePurchaseMatchAction, undoPurchaseMatchAction } from "@/modules/attendance/lib/identity/actions";
import type { PurchaseReviewRow } from "@/modules/attendance/lib/purchase/review-queries";

/**
 * Reverses one match change and tells the admin how it went. An error (for
 * example "changed by someone else") is shown as a toast, never swallowed.
 */
export async function undoMatchChange(clubSlug: string, eventId: string, refresh: () => void): Promise<void> {
  try {
    const result = await undoPurchaseMatchAction(clubSlug, eventId);
    if ("error" in result) {
      toast.error(`Couldn't undo — ${result.error}`);
      refresh();
      return;
    }
    if (result.warnings && result.warnings.length > 0) toast.warning(`Change undone. ${result.warnings.join(" ")}`);
    else toast.success("Change undone.");
    refresh();
  } catch {
    toast.error("Undo failed unexpectedly.");
  }
}

/** A success toast for a match change, with an Undo button when the change was recorded. */
export function toastChange(
  message: string,
  opts: { clubSlug: string; eventId: string | null; refresh: () => void; warnings?: string[] },
): void {
  const action = opts.eventId
    ? { label: "Undo", onClick: () => void undoMatchChange(opts.clubSlug, opts.eventId!, opts.refresh) }
    : undefined;
  if (opts.warnings && opts.warnings.length > 0) {
    toast.warning(`${message} ${opts.warnings.join(" ")}`, { action });
  } else {
    toast.success(message, { action });
  }
}

/**
 * The action buttons for one purchases-table row: Match… / Change open the
 * MatchPanel (owned by the table), Approve accepts a saved suggestion in one
 * click, and Undo reverses the row's latest recorded change.
 */
export function PurchaseRowActions({
  clubSlug,
  row,
  panelOpen,
  onOpenPanel,
}: {
  clubSlug: string;
  row: PurchaseReviewRow;
  panelOpen: boolean;
  onOpenPanel: () => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const refresh = () => router.refresh();
  const unmatched = row.matchStatus === "unmatched";

  function handleApprove() {
    const personId = row.suggestedPersonId;
    const name = row.suggestedPersonName;
    if (!personId) return;
    startTransition(async () => {
      try {
        const result = await changePurchaseMatchAction(clubSlug, row.id, { personId });
        if ("error" in result) {
          toast.error(`Couldn't approve — ${result.error}`);
          refresh();
          return;
        }
        toastChange(`Matched to ${name ?? "the suggested person"}.`, {
          clubSlug,
          eventId: result.eventId,
          refresh,
          warnings: result.warnings,
        });
        refresh();
      } catch {
        toast.error("Approve failed unexpectedly.");
      }
    });
  }

  function handleUndo() {
    const eventId = row.latestEvent?.id;
    if (!eventId) return;
    startTransition(() => undoMatchChange(clubSlug, eventId, refresh));
  }

  return (
    <div className="flex items-center justify-end gap-2">
      {unmatched && row.suggestedPersonId && (
        <>
          <span className="text-xs text-mute">Suggested: {row.suggestedPersonName ?? "unknown"}</span>
          <Button size="sm" onClick={handleApprove} disabled={isPending}>
            Approve
          </Button>
        </>
      )}
      {!panelOpen && (
        <Button variant="outline" size="sm" onClick={onOpenPanel} disabled={isPending}>
          {unmatched ? "Match…" : "Change"}
        </Button>
      )}
      {row.latestEvent && (
        <Button variant="ghost" size="sm" onClick={handleUndo} disabled={isPending} title={`Undo the last change (${row.latestEvent.action} by ${row.latestEvent.by})`}>
          Undo
        </Button>
      )}
    </div>
  );
}
