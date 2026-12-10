import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { ChangelogPage } from "@/lib/panel-db/changelog/changelog-schema";

/** Release notes, newest first, five versions a page. `base` is the page's own path; the page number goes in `?page=`. */
export function ChangelogList({ data, base, showPosted = false }: Readonly<{ data: ChangelogPage; base: string; showPosted?: boolean }>) {
  return (
    <div className="flex flex-col gap-4">
      {data.items.map((entry) => (
        <Card key={entry.version}>
          <CardHeader>
            <CardTitle className="flex flex-wrap items-center gap-2">
              Version {entry.version}
              <span className="font-normal text-muted-foreground">{entry.title}</span>
              {showPosted ? <Badge variant={entry.postedAt ? "default" : "secondary"}>{entry.postedAt ? "Announced" : "Not announced"}</Badge> : null}
            </CardTitle>
            <CardDescription>
              {entry.date}
              {showPosted && entry.postedAt ? ` · announced ${new Date(entry.postedAt).toLocaleString("en")}` : ""}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="list-disc space-y-1 pl-5 text-sm">
              {entry.items.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </CardContent>
        </Card>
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
