import { Button, EmptyState, Section, Tag } from "./primitives";
import type { ChangelogPage } from "@/lib/panel-db/changelog/changelog-schema";

const day = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** Release notes, newest first, five versions a page; `base` is the page's own path and the page number goes in `?page=`. `showPosted` adds the announcement state (administrators only). */
export function Releases({ data, base, showPosted = false }: Readonly<{ data: ChangelogPage; base: string; showPosted?: boolean }>) {
  return (
    <Section title="Releases" caption="Newest first.">
      {data.items.length === 0 ? (
        <EmptyState icon="doc" title="No release notes yet" />
      ) : (
        <div>
          {data.items.map((entry, index) => (
            <div className="clrel" key={entry.version}>
              <div className="clh">
                <b>v{entry.version}</b>
                <span className="ttl">{entry.title}</span>
                <span className="dt">{day(entry.date)}</span>
                <span className="grow" />
                {data.page === 1 && index === 0 && <Tag tone="ac">Latest</Tag>}
                {showPosted && <Tag tone={entry.postedAt ? "ac" : undefined}>{entry.postedAt ? "Announced" : "Not announced"}</Tag>}
              </div>
              {entry.items.map((line) => (
                <div className="clit" key={line}>
                  <p>{line}</p>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
      {data.pages > 1 && (
        <nav aria-label="Pages" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          {data.page > 1 ? (
            <Button variant="soft" href={`${base}?page=${data.page - 1}`}>
              Newer
            </Button>
          ) : (
            <span />
          )}
          <span className="when">
            Page {data.page} of {data.pages}
          </span>
          {data.page < data.pages ? (
            <Button variant="soft" href={`${base}?page=${data.page + 1}`}>
              Older
            </Button>
          ) : (
            <span />
          )}
        </nav>
      )}
    </Section>
  );
}
