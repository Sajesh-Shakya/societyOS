import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PackBuilder } from "@/components/forms/PackBuilder";
import { NO_CLOSURES } from "@/domain/calendar/working-days";
import { getForm } from "@/domain/forms/registry";
import { getProcess } from "@/domain/processes/registry";
import { getRulebook } from "@/domain/rules/registry";
import { todayIso } from "@/server/env";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const form = getForm(decodeURIComponent((await params).id));
  return form
    ? { title: `Prepare: ${form.title}`, description: `Prepare your answers for the ${form.title} request before a committee member submits the union's form.` }
    : { title: "Form not found" };
}

/** Try a form without signing in. Answers stay in the browser tab and are gone when it closes. */
export default async function FormPage({ params }: Props) {
  const form = getForm(decodeURIComponent((await params).id));
  if (!form) notFound();
  const process = getProcess(form.processIds[0]);
  const rulebook = getRulebook(form.universityId);
  return (
    <div className="mx-auto max-w-page px-4 py-8 sm:px-6 sm:py-12">
      {process ? (
        <p className="text-sm">
          <Link href={`/processes/${process.id}`} className="text-accent underline decoration-accent/40 underline-offset-4 hover:decoration-accent">{process.title}</Link>
        </p>
      ) : null}
      <p className="eyebrow mt-6">{rulebook?.name} · Committee Admin Form</p>
      <h1 className="mt-3 break-words font-display text-3xl font-medium tracking-tight sm:text-4xl">{form.title}</h1>
      <p className="mt-4 max-w-prose leading-relaxed text-mute">
        Work out your answers here, then copy them into the union&apos;s form. Nothing you type on this page is saved or sent anywhere.
        Do not enter student numbers, phone numbers or bank details.
      </p>
      <div className="mt-8">
        <PackBuilder form={form} initial={{}} today={todayIso()} calendar={rulebook?.calendar ?? NO_CLOSURES} />
      </div>
    </div>
  );
}
