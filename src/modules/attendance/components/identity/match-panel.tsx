"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Badge } from "@/modules/attendance/components/ui/badge";
import { Button } from "@/modules/attendance/components/ui/button";
import { Checkbox } from "@/modules/attendance/components/ui/checkbox";
import { Input } from "@/modules/attendance/components/ui/input";
import { Label } from "@/modules/attendance/components/ui/label";
import { searchPeople } from "@/modules/attendance/lib/attendance/actions";
import {
  changePurchaseMatchAction,
  countSameNameUnmatchedAction,
  matchPurchaseToPersonAction,
  matchSameNameAction,
  suggestPersonsAction,
} from "@/modules/attendance/lib/identity/actions";
import { toastChange } from "@/modules/attendance/components/purchase/purchase-row-actions";
import type { CidEffect } from "@/modules/attendance/lib/identity/suggestions";
import { normalizeCidOrNull } from "@/modules/attendance/lib/utils";

interface Candidate {
  personId: string;
  fullName: string;
  email: string;
  cid: string | null;
  cidSource: string | null;
  /** Unknown for search results (the search RPC doesn't return cid_source). */
  cidEffect: CidEffect | null;
}

const EFFECT_LABEL: Record<CidEffect, string> = {
  set: "CID would fill a blank",
  overwrite: "CID would overwrite theirs",
  flag: "CID would be flagged",
  ignore: "CID would be ignored (theirs is better-sourced)",
  confirm: "Same CID",
  none: "",
};

/** Default for "Use this purchase's CID": on only when the CID would actually be written. */
function defaultAdopt(candidate: Candidate, purchaseCid: string | null): boolean {
  if (!purchaseCid) return false;
  if (candidate.cidEffect) return candidate.cidEffect === "set" || candidate.cidEffect === "overwrite";
  return candidate.cid === null;
}

/**
 * Inline panel for hand-matching one unmatched purchase: suggested people
 * (email / unique-name / close-spelling matches), a name search, an optional
 * "use this purchase's CID" checkbox, and a confirm button. After a match it
 * offers to match the other unmatched purchases with the same name.
 *
 * In "change" mode (an already-matched purchase) it moves the purchase to
 * another person or marks it unmatched. CID adoption is not offered there:
 * switching a matched purchase never adopts its CID.
 */
export function MatchPanel({
  clubSlug,
  purchase,
  mode = "match",
  onMatched,
  onCancel,
}: {
  clubSlug: string;
  purchase: { id: string; rawPersonName: string; rawCid: string | null; matchedPersonName?: string | null };
  mode?: "match" | "change";
  onMatched: () => void;
  onCancel: () => void;
}) {
  const router = useRouter();
  const refresh = () => router.refresh();
  const isChange = mode === "change";
  const purchaseCid = normalizeCidOrNull(purchase.rawCid);
  /** Other unmatched purchases with the same name, offered after a hand match. */
  const [sameNameCount, setSameNameCount] = useState<number | null>(null);
  const [suggestions, setSuggestions] = useState<Candidate[] | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Candidate[] | null>(null);
  const [selected, setSelected] = useState<Candidate | null>(null);
  const [adoptCid, setAdoptCid] = useState(false);
  const [isSearching, startSearch] = useTransition();
  const [isMatching, startMatch] = useTransition();

  useEffect(() => {
    let cancelled = false;
    suggestPersonsAction(clubSlug, purchase.id)
      .then((result) => {
        if (cancelled) return;
        if ("error" in result) {
          toast.error(result.error);
          setSuggestions([]);
        } else {
          setSuggestions(result);
        }
      })
      .catch(() => {
        if (!cancelled) {
          toast.error("Couldn't load suggestions");
          setSuggestions([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [clubSlug, purchase.id]);

  function select(candidate: Candidate) {
    setSelected(candidate);
    setAdoptCid(defaultAdopt(candidate, purchaseCid));
  }

  function handleSearch(value: string) {
    setQuery(value);
    if (value.trim().length < 2) {
      setResults(null);
      return;
    }
    startSearch(async () => {
      try {
        const found = await searchPeople(clubSlug, value);
        setResults(
          found.map((p) => ({
            personId: p.id,
            fullName: p.fullName,
            email: p.email,
            cid: p.cid,
            cidSource: null,
            cidEffect: null,
          }))
        );
      } catch {
        toast.error("Search failed");
      }
    });
  }

  /** After a hand match: offer the same-name batch if there is anything to match, else close. */
  async function offerSameNameOrClose() {
    try {
      const res = await countSameNameUnmatchedAction(clubSlug, purchase.id);
      if ("ok" in res && res.count > 0) {
        setSameNameCount(res.count);
        refresh();
        return;
      }
    } catch {
      // The offer is optional: the match itself is saved, so just close.
    }
    onMatched();
  }

  function handleConfirm() {
    if (!selected) return;
    const person = selected;
    if (isChange) {
      startMatch(async () => {
        try {
          const result = await changePurchaseMatchAction(clubSlug, purchase.id, { personId: person.personId });
          if ("error" in result) {
            toast.error(`Couldn't change — ${result.error}`);
            return;
          }
          if (!result.changed) toast.info(`Already matched to ${person.fullName}.`);
          else toastChange(`Changed to ${person.fullName}.`, { clubSlug, eventId: result.eventId, refresh, warnings: result.warnings });
          onMatched();
        } catch {
          toast.error("Change failed unexpectedly.");
        }
      });
      return;
    }
    startMatch(async () => {
      try {
        const result = await matchPurchaseToPersonAction(clubSlug, purchase.id, person.personId, {
          adoptCid: adoptCid && purchaseCid !== null,
        });
        if ("error" in result) {
          toast.error(`Couldn't match — ${result.error}`);
          return;
        }
        const undo = { clubSlug, eventId: result.eventId, refresh };
        if (result.warnings && result.warnings.length > 0) {
          toastChange(`Matched to ${person.fullName}.`, { ...undo, warnings: result.warnings });
        } else {
          const decision = result.cid.decision;
          if (decision === "flag") {
            toastChange(
              `Matched to ${person.fullName}. Their CID was kept; the CID conflict was recorded for review on the People review page.`,
              undo
            );
          } else if (decision === "ignore") {
            toastChange(`Matched to ${person.fullName}. Their better-sourced CID was kept (the difference was logged).`, undo);
          } else if (decision === "set" || decision === "overwrite") {
            toastChange(`Matched to ${person.fullName} and saved the purchase's CID.`, undo);
          } else {
            toastChange(`Matched to ${person.fullName}.`, undo);
          }
        }
        await offerSameNameOrClose();
      } catch {
        toast.error("Match failed unexpectedly.");
      }
    });
  }

  function handleMarkUnmatched() {
    startMatch(async () => {
      try {
        const result = await changePurchaseMatchAction(clubSlug, purchase.id, { unmatched: true });
        if ("error" in result) {
          toast.error(`Couldn't unmatch — ${result.error}`);
          return;
        }
        toastChange("Marked unmatched.", { clubSlug, eventId: result.eventId, refresh, warnings: result.warnings });
        onMatched();
      } catch {
        toast.error("Unmatch failed unexpectedly.");
      }
    });
  }

  function handleSameName() {
    const person = selected;
    if (!person) return;
    startMatch(async () => {
      try {
        const result = await matchSameNameAction(clubSlug, purchase.id, person.personId);
        if ("error" in result) {
          toast.error(`Couldn't match the others — ${result.error}`);
          return;
        }
        const message = `${result.matched} matched${result.failed ? `, ${result.failed} failed` : ""}.`;
        if (result.failed) toast.warning(message);
        else toast.success(message);
        onMatched();
      } catch {
        toast.error("Matching the others failed unexpectedly.");
      }
    });
  }

  function renderList(list: Candidate[]) {
    return (
      <ul className="flex flex-col gap-1">
        {list.map((c) => {
          const isSelected = selected?.personId === c.personId;
          return (
            <li key={c.personId} className="flex items-center justify-between gap-2 py-1">
              <div className="min-w-0">
                <div className="text-sm">{c.fullName}</div>
                <div className="text-xs text-mute">
                  {c.email}
                  {" · CID "}
                  {c.cid ?? "none"}
                  {c.cidSource ? ` (${c.cidSource})` : ""}
                </div>
                {c.cidEffect && EFFECT_LABEL[c.cidEffect] && (
                  <div className="text-xs text-mute">{EFFECT_LABEL[c.cidEffect]}</div>
                )}
              </div>
              {isSelected ? (
                <Badge variant="secondary">Selected</Badge>
              ) : (
                <Button size="sm" variant="secondary" onClick={() => select(c)} disabled={isMatching}>
                  Select
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    );
  }

  const searchInputId = `match-search-${purchase.id}`;
  const adoptId = `match-adopt-${purchase.id}`;

  if (sameNameCount !== null) {
    const label =
      sameNameCount === 1
        ? "Also match 1 other purchase with the same name"
        : `Also match ${sameNameCount} other purchases with the same name`;
    return (
      <div className="flex flex-col gap-3 p-3" data-testid="match-panel">
        <div className="text-sm">
          Matched <span className="font-medium">{purchase.rawPersonName}</span>
          {selected ? ` to ${selected.fullName}` : ""}. Other unmatched purchases look like the same buyer
          (same name, and same email or CID).
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" onClick={handleSameName} disabled={isMatching}>
            {isMatching ? "Matching…" : label}
          </Button>
          <Button size="sm" variant="ghost" onClick={onMatched} disabled={isMatching}>
            No thanks
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 p-3" data-testid="match-panel">
      <div className="text-sm">
        {isChange ? "Change who bought " : "Match "}
        <span className="font-medium">{purchase.rawPersonName}</span>
        {purchaseCid ? ` (CID ${purchaseCid})` : ""}
        {isChange
          ? purchase.matchedPersonName
            ? ` — now matched to ${purchase.matchedPersonName}`
            : ""
          : " to a person"}
      </div>

      <div className="flex flex-col gap-1">
        <div className="text-xs font-medium text-mute">Suggestions</div>
        {suggestions === null ? (
          <p className="text-sm text-mute">Loading…</p>
        ) : suggestions.length === 0 ? (
          <p className="text-sm text-mute">No email or unique-name match.</p>
        ) : (
          renderList(suggestions)
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={searchInputId}>Search by name</Label>
        <Input
          id={searchInputId}
          value={query}
          onChange={(e) => handleSearch(e.target.value)}
          placeholder="Start typing a name…"
        />
        {isSearching && <p className="text-xs text-mute">Searching…</p>}
        {results && results.length > 0 && renderList(results)}
        {results && results.length === 0 && <p className="text-sm text-mute">No matches.</p>}
      </div>

      {!isChange && (
        <div className="flex items-center gap-2">
          <Checkbox
            id={adoptId}
            checked={adoptCid && purchaseCid !== null}
            disabled={purchaseCid === null || isMatching}
            onCheckedChange={(v) => setAdoptCid(v === true)}
          />
          <Label htmlFor={adoptId} className={purchaseCid === null ? "text-mute" : undefined}>
            Use this purchase&apos;s CID for them
          </Label>
        </div>
      )}

      <div className="flex items-center gap-2">
        <Button size="sm" onClick={handleConfirm} disabled={!selected || isMatching}>
          {isMatching
            ? isChange
              ? "Saving…"
              : "Matching…"
            : selected
              ? `${isChange ? "Change" : "Match"} to ${selected.fullName}`
              : "Select a person"}
        </Button>
        {isChange && (
          <Button size="sm" variant="outline" onClick={handleMarkUnmatched} disabled={isMatching}>
            Mark unmatched
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={onCancel} disabled={isMatching}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
