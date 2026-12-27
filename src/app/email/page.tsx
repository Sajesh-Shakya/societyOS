import type { Metadata } from "next";
import Link from "next/link";
import { EmailReader } from "@/components/intake/EmailReader";

export const metadata: Metadata = {
  title: "Read a Union email",
  description: "Paste an email from Imperial College Union to see whether it says received, approved, returned or turned down.",
};

export default function EmailPage() {
  return (
    <div className="mx-auto max-w-page px-4 py-8 sm:px-6 sm:py-12">
      <p className="eyebrow">Imperial College Union</p>
      <h1 className="mt-3 font-display text-3xl font-medium tracking-tight sm:text-4xl">Read a Union email</h1>
      <p className="mt-4 max-w-prose leading-relaxed text-mute">
        Paste a reply from the Union to see what it means for your request: received, approved, returned for changes or turned down, with any
        reference number and dates it mentions.{" "}
        <Link href="/app" className="text-accent underline decoration-accent/40 underline-offset-4 hover:decoration-accent">Sign in</Link>{" "}
        to do this on a tracked request and update its status in one step.
      </p>
      <div className="mt-8 max-w-prose">
        <EmailReader />
      </div>
    </div>
  );
}
