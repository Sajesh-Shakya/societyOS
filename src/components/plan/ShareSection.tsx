"use client";

import Link from "next/link";
import type { FaqItem } from "@/domain/event";
import { Disclosure } from "@/components/ui/Disclosure";
import { CopyButton } from "./CopyButton";

export function ShareSection({
  announcement,
  faqItems,
  faqPath,
  faqUrl,
  hasLocalEdits,
}: {
  announcement: string;
  faqItems: FaqItem[];
  faqPath: string;
  /** Null for a saved society event, which has no public member page yet. */
  faqUrl: string | null;
  hasLocalEdits: boolean;
}) {
  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <section aria-labelledby="announce-heading">
        <h3 id="announce-heading" className="section-title">WhatsApp announcement</h3>
        <p className="mt-1 text-sm text-mute">Written from the details you confirmed. Paste it into your group chat.</p>
        <pre className="mt-3 whitespace-pre-wrap rounded border border-line bg-wash p-3 font-sans text-[15px] leading-relaxed">{announcement}</pre>
        <div className="no-print mt-3"><CopyButton text={announcement} label="Copy announcement" /></div>
      </section>

      <section aria-labelledby="faq-heading">
        <h3 id="faq-heading" className="section-title">Member FAQ</h3>
        <p className="mt-1 text-sm text-mute">
          {faqUrl
            ? "Members can read these and ask questions on a page you share. Anything not covered here gets “the committee hasn’t confirmed that yet”, never a guess."
            : "Answers written from the details you confirmed. Paste them into your group chat or pin them."}
        </p>
        <ul className="mt-3 divide-y divide-line border-y border-line" aria-label="Member questions">
          {faqItems.map((f) => (
            <li key={f.question}>
              <Disclosure as="p" title={f.question}>
                <p className="mb-3 max-w-prose text-mute">{f.answer}</p>
              </Disclosure>
            </li>
          ))}
        </ul>
        <div className="no-print mt-3 flex flex-wrap items-center gap-3">
          {faqUrl ? (
            <>
              <CopyButton text={faqUrl} label="Copy member link" />
              <Link href={faqPath} className="btn-quiet">Open member page</Link>
            </>
          ) : (
            <CopyButton text={faqItems.map((f) => `${f.question}\n${f.answer}`).join("\n\n")} label="Copy FAQ" />
          )}
        </div>
        {hasLocalEdits ? (
          <p className="mt-3 rounded border border-warn-line bg-warn-soft px-3 py-2 text-sm text-warn">
            Sandbox edits stay in this browser. The member page shows the details as you first confirmed them. Sign in
            to a workspace to publish changes.
          </p>
        ) : null}
      </section>
    </div>
  );
}
