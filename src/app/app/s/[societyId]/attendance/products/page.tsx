import { redirect } from "next/navigation";
import { ProductManager } from "@/modules/attendance/components/products/product-manager";
import { ClubNotLinkedError, requireAdmin, UnauthorizedError } from "@/modules/attendance/lib/auth/require-admin";
import { listProductsWithPrices } from "@/modules/attendance/lib/products/queries";

export const dynamic = "force-dynamic";

export default async function AttendanceProductsPage({
  params,
}: {
  params: Promise<{ societyId: string }>;
}) {
  const { societyId } = await params;
  let clubId: string;
  try {
    ({ clubId } = await requireAdmin(societyId));
  } catch (error) {
    if (error instanceof ClubNotLinkedError) redirect(`/app/s/${societyId}/attendance`);
    if (error instanceof UnauthorizedError) redirect(`/login?next=${encodeURIComponent(`/app/s/${societyId}/attendance/products`)}`);
    throw error;
  }

  const products = await listProductsWithPrices(clubId);

  return (
    <div className="max-w-4xl">
      <p className="text-sm text-mute">
        Prices are copied onto each purchase when it is uploaded, so changing a price never changes past revenue.
      </p>
      <div className="mt-6">
        <ProductManager clubSlug={societyId} products={products} />
      </div>
    </div>
  );
}
