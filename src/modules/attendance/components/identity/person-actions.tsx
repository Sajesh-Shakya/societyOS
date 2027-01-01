"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/modules/attendance/components/ui/button";
import { Input } from "@/modules/attendance/components/ui/input";
import { archivePersonAction, renamePersonAction, unarchivePersonAction } from "@/modules/attendance/lib/identity/actions";

/** "Edit name" (inline) and "Archive" for one person in the people review. */
export function PersonActions({
  clubSlug,
  personId,
  fullName,
}: {
  clubSlug: string;
  personId: string;
  fullName: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(fullName);

  function run(task: () => Promise<{ ok: true } | { ok: true; fullName: string } | { error: string }>, success: string) {
    startTransition(async () => {
      try {
        const result = await task();
        if ("error" in result) {
          toast.error(result.error);
          return;
        }
        toast.success(success);
        setEditing(false);
        router.refresh();
      } catch {
        toast.error("Something went wrong. Please try again.");
      }
    });
  }

  function save() {
    run(() => renamePersonAction(clubSlug, personId, name), "Name updated.");
  }

  function archive() {
    if (
      !window.confirm(
        `Archive ${fullName}? They are hidden from this review and from search. Their attendance and purchases are kept, and you can restore them below.`,
      )
    )
      return;
    run(() => archivePersonAction(clubSlug, personId), "Archived.");
  }

  if (editing) {
    return (
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <Input
          aria-label="Full name"
          className="h-8 w-56"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoFocus
          disabled={isPending}
        />
        <Button size="sm" type="submit" disabled={isPending || name.trim() === ""}>
          {isPending ? "Saving…" : "Save"}
        </Button>
        <Button
          size="sm"
          type="button"
          variant="secondary"
          disabled={isPending}
          onClick={() => {
            setName(fullName);
            setEditing(false);
          }}
        >
          Cancel
        </Button>
      </form>
    );
  }

  return (
    <div className="flex gap-2">
      <Button size="sm" variant="secondary" disabled={isPending} onClick={() => setEditing(true)}>
        Edit name
      </Button>
      <Button size="sm" variant="secondary" disabled={isPending} onClick={archive}>
        Archive
      </Button>
    </div>
  );
}

/** "Restore" for one archived person. */
export function RestoreButton({ clubSlug, personId }: { clubSlug: string; personId: string }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  return (
    <Button
      size="sm"
      variant="secondary"
      disabled={isPending}
      onClick={() =>
        startTransition(async () => {
          try {
            const result = await unarchivePersonAction(clubSlug, personId);
            if ("error" in result) toast.error(result.error);
            else toast.success("Restored.");
            router.refresh();
          } catch {
            toast.error("Something went wrong. Please try again.");
          }
        })
      }
    >
      {isPending ? "Restoring…" : "Restore"}
    </Button>
  );
}
