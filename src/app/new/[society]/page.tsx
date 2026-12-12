import { notFound } from "next/navigation";
import { Composer } from "@/components/Composer";
import { societyById } from "@/lib/societies";

export default async function NewPlanPage({ params }: { params: Promise<{ society: string }> }) {
  const { society: id } = await params;
  const society = societyById(id);
  if (!society) notFound(); // unknown or mock society
  return <Composer society={society} />;
}
