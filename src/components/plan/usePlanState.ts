"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { z } from "zod";
import { checklistEntrySchema, planContentSchema, type PlanContent } from "@/domain/event";
import type { Checklist } from "@/domain/plan-eval";

export type { Checklist };

const savedSchema = z.object({ content: planContentSchema, checklist: z.record(z.string().max(80), checklistEntrySchema) });

export type SaveState = "idle" | "pending" | "saving" | "saved" | "error";

/** Saved workspace events persist through the server; `save` is absent for viewers. */
export interface RemoteStore {
  checklist: Checklist;
  save?: (content: PlanContent, checklist: Checklist) => Promise<{ ok: true } | { ok: false; error: string }>;
}

const SAVE_DELAY_MS = 700;

/**
 * Sandbox plans are public and read-only on the server, so edits live in this browser only.
 * Saved workspace events (`remote`) are written back to the database a moment after each change.
 */
export function usePlanState(planId: string, initial: PlanContent, remote?: RemoteStore) {
  const key = `societyos:plan:${planId}`;
  const [content, setContentState] = useState(initial);
  const [checklist, setChecklistState] = useState<Checklist>(remote?.checklist ?? {});
  const [hasLocalEdits, setHasLocalEdits] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [saveError, setSaveError] = useState<string | null>(null);
  const isRemote = remote !== undefined;
  const save = remote?.save;
  const pending = useRef<{ timer: ReturnType<typeof setTimeout>; flush: () => void } | null>(null);
  const latest = useRef(0);

  // Loaded after mount so the server and first client render match.
  useEffect(() => {
    if (isRemote) return;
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
  }, [key, isRemote]);

  // A change still waiting for its delay is sent when the page is left. Closing or reloading the
  // tab does not unmount, so the browser is asked to confirm while a save is outstanding.
  useEffect(() => () => pending.current?.flush(), []);
  useEffect(() => {
    if (saveState !== "saving" && saveState !== "pending") return;
    const warn = (event: BeforeUnloadEvent) => {
      pending.current?.flush();
      event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [saveState]);

  const persist = useCallback(
    (next: { content: PlanContent; checklist: Checklist }) => {
      if (isRemote) {
        if (!save) return;
        // A half-typed edit (an empty label) is held back until the row is valid again; the last
        // valid change keeps its place in the queue.
        if (!savedSchema.safeParse(next).success) return;
        if (pending.current) clearTimeout(pending.current.timer);
        setSaveState("pending");
        const id = ++latest.current;
        const flush = () => {
          if (pending.current) clearTimeout(pending.current.timer);
          pending.current = null;
          setSaveState("saving");
          void save(next.content, next.checklist).then(
            (result) => {
              if (id !== latest.current) return;
              setSaveState(result.ok ? "saved" : "error");
              setSaveError(result.ok ? null : result.error);
            },
            () => {
              if (id !== latest.current) return;
              setSaveState("error");
              setSaveError("Not saved. Check your connection; we will retry on your next change.");
            },
          );
        };
        pending.current = { timer: setTimeout(flush, SAVE_DELAY_MS), flush };
        return;
      }
      setHasLocalEdits(true);
      // A half-typed edit (an empty label) is not saved, so it cannot invalidate the last good copy.
      if (!savedSchema.safeParse(next).success) return;
      try {
        window.localStorage.setItem(key, JSON.stringify(next));
      } catch {
        // Private browsing or full storage: edits still work for this visit.
      }
    },
    [key, isRemote, save],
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

  return { content, checklist, setContent, setChecklist, hasLocalEdits, reset, saveState, saveError };
}
