"use client";

import { useCallback, useEffect, useState } from "react";
import { z } from "zod";
import { checklistEntrySchema, planContentSchema, type ChecklistEntry, type PlanContent } from "@/domain/event";

export type Checklist = Record<string, ChecklistEntry>;

const savedSchema = z.object({ content: planContentSchema, checklist: z.record(z.string().max(80), checklistEntrySchema) });

/**
 * Sandbox plans are public and read-only on the server, so edits live in this browser only.
 * Saved workspace events (signed-in) persist through the database instead.
 */
export function usePlanState(planId: string, initial: PlanContent) {
  const key = `societyos:plan:${planId}`;
  const [content, setContentState] = useState(initial);
  const [checklist, setChecklistState] = useState<Checklist>({});
  const [hasLocalEdits, setHasLocalEdits] = useState(false);

  // Loaded after mount so the server and first client render match.
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(key);
      if (!raw) return;
      const parsed = savedSchema.safeParse(JSON.parse(raw));
      if (!parsed.success) return;
      setContentState(parsed.data.content);
      setChecklistState(parsed.data.checklist);
      setHasLocalEdits(true);
    } catch {
      // Storage unavailable or corrupt: keep the server copy.
    }
  }, [key]);

  const persist = useCallback(
    (next: { content: PlanContent; checklist: Checklist }) => {
      setHasLocalEdits(true);
      // A half-typed edit (an empty label) is not saved, so it cannot invalidate the last good copy.
      if (!savedSchema.safeParse(next).success) return;
      try {
        window.localStorage.setItem(key, JSON.stringify(next));
      } catch {
        // Private browsing or full storage: edits still work for this visit.
      }
    },
    [key],
  );

  const setContent = useCallback(
    (next: PlanContent) => {
      setContentState(next);
      persist({ content: next, checklist });
    },
    [checklist, persist],
  );
  const setChecklist = useCallback(
    (next: Checklist) => {
      setChecklistState(next);
      persist({ content, checklist: next });
    },
    [content, persist],
  );
  const reset = useCallback(() => {
    setContentState(initial);
    setChecklistState({});
    setHasLocalEdits(false);
    try {
      window.localStorage.removeItem(key);
    } catch {
      // Nothing to clear.
    }
  }, [initial, key]);

  return { content, checklist, setContent, setChecklist, hasLocalEdits, reset };
}
