import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MemberFaq } from "@/components/plan/MemberFaq";
import { formatLongDate } from "@/domain/rules/presets";
import { loadDemoPlan } from "@/server/store/demo";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Event FAQ", robots: { index: false, follow: false } };

/** Read-only page for members: confirmed details and a question box. No committee data. */
export default async function MemberFaqPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const plan = await loadDemoPlan(id);
  if (!plan) notFound();
  const { facts, faqItems } = plan.content;
  return (
    <div className="mx-auto max-w-prose px-4 py-10 sm:px-6">
      <p className="eyebrow">Event FAQ</p>
      <h1 className="mt-3 font-display text-4xl font-medium tracking-tight">{facts.title}</h1>
      <p className="mt-3 text-lg text-mute">
        {facts.eventDate ? formatLongDate(facts.eventDate) : "Date to be confirmed"}
        {facts.location ? ` · ${facts.location}` : ""}
      </p>
      <dl className="mt-8 divide-y divide-line border-y border-line">
        {faqItems.map((f) => (
          <div key={f.question} className="py-4">
            <dt className="font-semibold">{f.question}</dt>
            <dd className="mt-1 leading-relaxed text-mute">{f.answer}</dd>
          </div>
        ))}
      </dl>
      <MemberFaq planId={plan.id} />
      <p className="mt-10 text-sm text-mute">
        Answers come only from details the committee has confirmed.{" "}
        <Link href="/" className="text-accent underline underline-offset-4">About Society OS</Link>
      </p>
    </div>
  );
}
