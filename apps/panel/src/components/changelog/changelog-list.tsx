import Link from "next/link";
import { Check, FileText } from "runeicons-react";
import { IconTile } from "@/components/kit/icon-tile";
import { Pill } from "@/components/kit/pill";
import { Button } from "@/components/ui/button";
import type { ChangelogPage } from "@/lib/panel-db/changelog/changelog-schema";

/** Release notes, newest first, five versions a page. `base` is the page's own path; the page number goes in `?page=`. */
export function ChangelogList({ data, base, showPosted = false }: Readonly<{ data: ChangelogPage; base: string; showPosted?: boolean }>) {
  return (
    <div className="flex flex-col gap-4">
      {data.items.map((entry) => (
        <article key={entry.version} className="flex gap-4 rounded-xl border bg-card p-4">
          <IconTile icon={FileText} tint="blue" size="lg" />
          <div className="flex min-w-0 flex-1 flex-col gap-3">
            <header className="flex flex-wrap items-center gap-2">
              <Pill tint="blue">v{entry.version}</Pill>
              <h2 className="text-base font-semibold">{entry.title}</h2>
              <span className="text-xs text-muted-foreground">{entry.date}</span>
              {showPosted ? (
                <span className="ml-auto">
                  {entry.postedAt ? (
                    <Pill tint="green" dot>
                      <Check size={12} /> Announced
                    </Pill>
                  ) : (
                    <Pill dot>Not announced</Pill>
                  )}
                </span>
              ) : null}
            </header>
            <ul className="flex flex-col gap-1.5 text-sm">
              {entry.items.map((line) => (
                <li key={line} className="flex gap-2">
                  <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-tint-blue" />
                  {line}
                </li>
              ))}
            </ul>
          </div>
        </article>
      ))}
      {data.pages > 1 ? (
        <nav className="flex items-center justify-between text-sm" aria-label="Pages">
          <Button variant="outline" size="sm" disabled={data.page <= 1} asChild={data.page > 1}>
            {data.page > 1 ? <Link href={`${base}?page=${data.page - 1}`}>Newer</Link> : <span>Newer</span>}
          </Button>
          <span className="text-muted-foreground">
            Page {data.page} of {data.pages}
          </span>
          <Button variant="outline" size="sm" disabled={data.page >= data.pages} asChild={data.page < data.pages}>
            {data.page < data.pages ? <Link href={`${base}?page=${data.page + 1}`}>Older</Link> : <span>Older</span>}
          </Button>
        </nav>
      ) : null}
    </div>
  );
}
