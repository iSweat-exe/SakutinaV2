import { Button, EmptyState, Section, Tag, Tile } from "./primitives";
import type { ChangelogPage } from "@/lib/panel-db/changelog/changelog-schema";

const day = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** Release notes, newest first, five versions a page; `base` is the page's own path and the page number goes in `?page=`. `showPosted` adds the announcement state (administrators only). */
export function Releases({ data, base, showPosted = false }: Readonly<{ data: ChangelogPage; base: string; showPosted?: boolean }>) {
  return (
    <Section title="Releases" caption={`${data.total} ${data.total === 1 ? "version" : "versions"}, newest first.`}>
      {data.items.length === 0 ? (
        <EmptyState icon="doc" title="No release notes yet" />
      ) : (
        <div className="feed">
          {data.items.map((entry) => (
            <div className="row" key={entry.version} style={{ alignItems: "flex-start" }}>
              <Tile icon="doc" />
              <span className="grow">
                <b>
                  {entry.title}{" "}
                  <span className="when">
                    v{entry.version} · {day(entry.date)}
                  </span>
                </b>
                <ul style={{ margin: "8px 0 0", paddingLeft: 18, color: "var(--ink-2)", fontSize: 13.5, lineHeight: 1.5 }}>
                  {entry.items.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </span>
              {showPosted && <Tag tone={entry.postedAt ? "ac" : undefined}>{entry.postedAt ? "Announced" : "Not announced"}</Tag>}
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
