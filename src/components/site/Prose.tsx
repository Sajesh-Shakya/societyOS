export function Prose({ title, updated, children }: { title: string; updated: string; children: React.ReactNode }) {
  return (
    <article className="mx-auto max-w-prose px-4 py-12 sm:px-6">
      <p className="eyebrow">Last updated {updated}</p>
      <h1 className="mt-3 font-display text-4xl font-medium tracking-tight">{title}</h1>
      <div className="mt-8 space-y-4 leading-relaxed [&_a]:text-accent [&_a]:underline [&_a]:underline-offset-4 [&_h2]:mt-9 [&_h2]:font-display [&_h2]:text-2xl [&_h2]:font-medium [&_li]:ml-5 [&_li]:list-disc [&_ul]:space-y-2">
        {children}
      </div>
    </article>
  );
}
