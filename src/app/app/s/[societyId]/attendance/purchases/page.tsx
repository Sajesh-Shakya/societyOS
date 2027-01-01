import { redirect } from "next/navigation";
import { PurchasesTable } from "@/modules/attendance/components/purchase/purchases-table";
import { RecentUploads } from "@/modules/attendance/components/purchase/recent-uploads";
import { XlsxUploader } from "@/modules/attendance/components/purchase/xlsx-uploader";
import { ClubNotLinkedError, requireAdmin, UnauthorizedError } from "@/modules/attendance/lib/auth/require-admin";
import { listRecentUploads } from "@/modules/attendance/lib/purchase/interface";
import { listProducts } from "@/modules/attendance/lib/purchase/queries";
import {
  listDefaultPurchasesForReview,
  listPurchasesForReview,
  type PurchaseReviewRow,
} from "@/modules/attendance/lib/purchase/review-queries";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const PAGE_SIZE = 50;
const MAX_LIMIT = 1000;

function firstParam(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

export default async function AttendancePurchasesPage({
  params,
  searchParams,
}: {
  params: Promise<{ societyId: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { societyId } = await params;
  const query = await searchParams;
  let clubId: string;
  try {
    ({ clubId } = await requireAdmin(societyId));
  } catch (error) {
    if (error instanceof ClubNotLinkedError) redirect(`/app/s/${societyId}/attendance`);
    if (error instanceof UnauthorizedError) redirect(`/login?next=${encodeURIComponent(`/app/s/${societyId}/attendance/purchases`)}`);
    throw error;
  }

  const search = firstParam(query.q)?.trim() ?? "";
  const needsReviewOnly = firstParam(query.review) === "1";
  const requestedLimit = Number.parseInt(firstParam(query.limit) ?? "", 10);
  const hasLimit = Number.isFinite(requestedLimit) && requestedLimit > 0;
  const limit = hasLimit ? Math.min(requestedLimit, MAX_LIMIT) : PAGE_SIZE;

  const loadPurchases = async (): Promise<{ rows: PurchaseReviewRow[]; total: number }> => {
    if (!search && !needsReviewOnly && !hasLimit) {
      const [rows, all] = await Promise.all([
        listDefaultPurchasesForReview(clubId),
        listPurchasesForReview(clubId, { limit: 1, offset: 0 }),
      ]);
      return { rows, total: Math.max(all.total, rows.length) };
    }
    return listPurchasesForReview(clubId, { search, needsReviewOnly, limit, offset: 0 });
  };

  const [{ rows: purchases, total }, needsReview, products, recentUploads] = await Promise.all([
    loadPurchases(),
    listPurchasesForReview(clubId, { needsReviewOnly: true, limit: 1, offset: 0 }),
    listProducts(clubId),
    listRecentUploads(clubId, 5),
  ]);
  const filtered = search !== "" || needsReviewOnly;

  return (
    <div className="space-y-8">
      <section className="sheet">
        <h2 className="section-title">Upload XLSX</h2>
        <p className="mt-1 max-w-prose text-sm text-mute">
          Pick which pass this file is for, then upload it — every row is recorded as a purchase of the pass you select. Expected columns: Name, Student ID (or Email), Member Type, Date Purchased.
        </p>
        <div className="mt-4">
          <XlsxUploader clubSlug={societyId} products={products} />
        </div>
        <div className="mt-6">
          <RecentUploads clubSlug={societyId} uploads={recentUploads} products={products} />
        </div>
      </section>

      <section className="section">
        <h2 className="section-title">Recent purchases ({purchases.length})</h2>
        {purchases.length > 0 || filtered ? (
          <div className="mt-4">
            <PurchasesTable
              clubSlug={societyId}
              purchases={purchases}
              total={total}
              needsReviewCount={needsReview.total}
              view={{ search, needsReviewOnly }}
            />
          </div>
        ) : (
          <p className="mt-3 text-sm text-mute">No purchases yet.</p>
        )}
      </section>
    </div>
  );
}
