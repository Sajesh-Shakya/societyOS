import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-prose px-4 py-20 sm:px-6">
      <p className="eyebrow">Not found</p>
      <h1 className="mt-3 font-display text-4xl font-medium tracking-tight">We could not find that page.</h1>
      <p className="mt-4 leading-relaxed text-mute">
        The link may be mistyped, or the plan may have been removed. Sandbox plans created while the app runs without a
        database are lost when it restarts.
      </p>
      <Link href="/sandbox" className="btn-primary mt-6">
        Start a new plan
      </Link>
    </div>
  );
}
