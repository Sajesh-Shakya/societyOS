"use client";

import { Fragment, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import { Badge } from "@/modules/attendance/components/ui/badge";
import { Button } from "@/modules/attendance/components/ui/button";
import { Input } from "@/modules/attendance/components/ui/input";
import { rematchUnmatchedPurchases } from "@/modules/attendance/lib/purchase/actions";
import { MatchPanel } from "@/modules/attendance/components/identity/match-panel";
import { PurchaseRowActions } from "@/modules/attendance/components/purchase/purchase-row-actions";
import type { MatchEvidence, PurchaseReviewRow } from "@/modules/attendance/lib/purchase/review-queries";

export interface PurchaseRow {
  id: string;
  rawPersonName: string;
  rawCid: string | null;
  rawEmail: string | null;
  productName: string | null;
  matchStatus: string;
  matchedPersonName: string | null;
  source: string;
  purchasedAt: string;
}

const MATCH_STATUS_VARIANT: Record<string, "secondary" | "destructive"> = {
  cid_matched: "secondary",
  email_matched: "secondary",
  name_matched: "secondary",
  manual_matched: "secondary",
  unmatched: "destructive",
};

const EVIDENCE_LABEL: Record<MatchEvidence, string> = {
  cid: "by CID",
  email: "by email",
  name: "by name",
  manual: "by hand",
};

/** How many more rows "Load more" asks for. */
const LOAD_MORE_STEP = 50;

/** The page's URL state: ?q= search, ?review=1 filter, ?limit= page size. */
export interface PurchasesView {
  search: string;
  needsReviewOnly: boolean;
}

/**
 * Previously showed only Source/Status/Purchased -- an unmatched row gave
 * no way to tell WHO it was or why matching failed (reported directly:
 * "I have no idea who this is or how to debug"). Name and CID (the two
 * fields lib/purchase/matcher.ts actually matches on) are always visible;
 * email is behind a toggle rather than always-on, matching the existing
 * "Show emails" pattern on the attendance screen.
 */
export function PurchasesTable({
  clubSlug,
  purchases,
  total,
  needsReviewCount,
  view,
}: {
  clubSlug: string;
  purchases: PurchaseReviewRow[];
  /** All rows the current view could show (for Load more). */
  total: number;
  /** Unmatched purchases with a saved suggestion, in the whole club. */
  needsReviewCount: number;
  view: PurchasesView;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [searchText, setSearchText] = useState(view.search);
  const [isNavigating, startNavigate] = useTransition();
  const [showEmails, setShowEmails] = useState(false);
  const [showOnlyUnmatched, setShowOnlyUnmatched] = useState(false);
  const [isRematching, startRematch] = useTransition();
  const [matchingId, setMatchingId] = useState<string | null>(null);

  const unmatchedCount = purchases.filter((p) => p.matchStatus === "unmatched").length;
  const visiblePurchases = showOnlyUnmatched
    ? purchases.filter((p) => p.matchStatus === "unmatched")
    : purchases;

  /** Navigates to this page with the given view; the server re-reads ?q=, ?review= and ?limit=. */
  function go(next: { search?: string; needsReviewOnly?: boolean; limit?: number }) {
    const params = new URLSearchParams();
    const search = (next.search ?? view.search).trim();
    const review = next.needsReviewOnly ?? view.needsReviewOnly;
    if (search) params.set("q", search);
    if (review) params.set("review", "1");
    if (next.limit) params.set("limit", String(next.limit));
    const qs = params.toString();
    startNavigate(() => router.push(qs ? `${pathname}?${qs}` : pathname, { scroll: false }));
  }

  function handleRematch() {
    startRematch(async () => {
      try {
        const result = await rematchUnmatchedPurchases(clubSlug);
        if (result.matched > 0) {
          toast.success(
            `Matched ${result.matched} purchase(s)${result.stillUnmatched > 0 ? ` (${result.stillUnmatched} still unmatched)` : ""}.`
          );
        } else {
          toast.info("No change — still unmatched. This person likely isn't in the system yet (e.g. hasn't attended a session).");
        }
        // Refresh either way: a re-check can save new suggestions without matching anything.
        router.refresh();
      } catch {
        toast.error("Re-check failed unexpectedly.");
      }
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <form
          role="search"
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            go({ search: searchText });
          }}
        >
          <Input
            type="search"
            aria-label="Search purchases"
            placeholder="Search name, CID or email…"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            className="h-8 w-56"
          />
          <Button type="submit" variant="outline" size="sm" disabled={isNavigating}>
            Search
          </Button>
          {view.search && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={isNavigating}
              onClick={() => {
                setSearchText("");
                go({ search: "" });
              }}
            >
              Clear
            </Button>
          )}
        </form>
        <Button
          variant={view.needsReviewOnly ? "secondary" : "outline"}
          size="sm"
          aria-pressed={view.needsReviewOnly}
          disabled={isNavigating}
          onClick={() => go({ needsReviewOnly: !view.needsReviewOnly })}
        >
          Needs review ({needsReviewCount})
        </Button>
      </div>
      <div className="flex items-center justify-end gap-2">
        {unmatchedCount > 0 && (
          <Button variant="outline" size="sm" disabled={isRematching} onClick={handleRematch}>
            {isRematching ? "Re-checking…" : `Re-check ${unmatchedCount} unmatched`}
          </Button>
        )}
        {unmatchedCount > 0 && (
          <Button variant="ghost" size="sm" onClick={() => setShowOnlyUnmatched((v) => !v)}>
            {showOnlyUnmatched ? "Show all" : `Show only unmatched (${unmatchedCount})`}
          </Button>
        )}
        <Button variant="ghost" size="sm" onClick={() => setShowEmails((v) => !v)}>
          {showEmails ? "Hide emails" : "Show emails"}
        </Button>
      </div>
      <div className="overflow-x-auto rounded-md border-2 border-line">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b-2 border-line">
              <th className="whitespace-nowrap px-3 py-2 text-left">Name</th>
              <th className="whitespace-nowrap px-3 py-2 text-left">CID</th>
              {showEmails && <th className="whitespace-nowrap px-3 py-2 text-left">Email</th>}
              <th className="whitespace-nowrap px-3 py-2 text-left">Product</th>
              <th className="whitespace-nowrap px-3 py-2 text-left">Status</th>
              <th className="whitespace-nowrap px-3 py-2 text-left">Source</th>
              <th className="whitespace-nowrap px-3 py-2 text-left">Purchased</th>
              <th className="px-3 py-2" aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {visiblePurchases.map((p) => (
              <Fragment key={p.id}>
                <tr className="border-b-2 border-line">
                  <td className="whitespace-nowrap px-3 py-2">
                    {p.rawPersonName}
                    {p.matchStatus !== "unmatched" && p.matchedPersonName && p.matchedPersonName !== p.rawPersonName && (
                      <span className="ml-1 text-xs text-mute">(matched: {p.matchedPersonName})</span>
                    )}
                    {p.evidence && (
                      <span className="ml-1 text-xs text-mute">· {EVIDENCE_LABEL[p.evidence]}</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-mute">{p.rawCid ?? "—"}</td>
                  {showEmails && (
                    <td className="whitespace-nowrap px-3 py-2 text-mute">{p.rawEmail ?? "—"}</td>
                  )}
                  <td className="whitespace-nowrap px-3 py-2">{p.productName ?? "—"}</td>
                  <td className="whitespace-nowrap px-3 py-2">
                    <Badge variant={MATCH_STATUS_VARIANT[p.matchStatus] ?? "secondary"}>{p.matchStatus}</Badge>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-mute">{p.source}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-mute">
                    {new Date(p.purchasedAt).toLocaleDateString()}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right">
                    <PurchaseRowActions
                      clubSlug={clubSlug}
                      row={p}
                      panelOpen={matchingId === p.id}
                      onOpenPanel={() => setMatchingId(p.id)}
                    />
                  </td>
                </tr>
                {matchingId === p.id && (
                  <tr className="border-b-2 border-line bg-wash/50">
                    <td colSpan={showEmails ? 8 : 7}>
                      <MatchPanel
                        clubSlug={clubSlug}
                        purchase={p}
                        mode={p.matchStatus === "unmatched" ? "match" : "change"}
                        onMatched={() => {
                          setMatchingId(null);
                          router.refresh();
                        }}
                        onCancel={() => setMatchingId(null)}
                      />
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
            {visiblePurchases.length === 0 && (
              <tr>
                <td colSpan={showEmails ? 8 : 7} className="px-3 py-4 text-center text-mute">
                  {view.search || view.needsReviewOnly ? "No purchases match." : "No purchases yet."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {purchases.length < total && (
        <div className="flex justify-center">
          <Button
            variant="outline"
            size="sm"
            disabled={isNavigating}
            onClick={() => go({ limit: purchases.length + LOAD_MORE_STEP })}
          >
            {isNavigating ? "Loading…" : `Load more (${purchases.length} of ${total} shown)`}
          </Button>
        </div>
      )}
    </div>
  );
}
