import type { Metadata } from "next";
import Link from "next/link";
import { DocsNav } from "@/components/docs/docs-nav";
import { DocsSearch, type SearchEntry } from "@/components/docs/docs-search";
import { DOC_GROUPS } from "@/content/docs";

export const metadata: Metadata = {
  title: { default: "Documentation", template: "%s · Sakutina docs" },
  description: "How to set up and use Sakutina, the Discord bot for economy, community and moderation.",
};

const SEARCH: readonly SearchEntry[] = DOC_GROUPS.flatMap((group) =>
  group.pages.flatMap((page) => [
    { href: `/docs/${page.slug}`, title: page.title, page: group.label },
    ...page.sections.map((section) => ({ href: `/docs/${page.slug}#${section.id}`, title: section.title, page: page.title })),
  ]),
);

/** The documentation is public: no sign-in, no server data. */
export default function DocsLayout({ children }: LayoutProps<"/docs">) {
  const nav = DOC_GROUPS.map((group) => ({ label: group.label, pages: group.pages.map(({ slug, title }) => ({ slug, title })) }));

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className="sticky top-0 z-30 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-[1400px] items-center gap-2 px-3 sm:gap-4 sm:px-6">
          <Link
            href="/docs/introduction"
            className="inline-flex min-h-10 items-center font-display text-lg font-bold tracking-wide uppercase"
          >
            Sakutina
          </Link>
          <div className="sm:ml-4">
            <DocsSearch entries={SEARCH} />
          </div>
          <nav aria-label="Site" className="ml-auto flex shrink-0 items-center gap-5 text-sm font-medium">
            <Link href="/docs/introduction" className="hidden sm:block">
              Home
            </Link>
            <Link href="/servers" className="inline-flex min-h-10 items-center text-muted-foreground hover:text-foreground">
              Dashboard
            </Link>
          </nav>
        </div>
        <details className="border-t lg:hidden">
          <summary className="cursor-pointer px-4 py-3 text-sm font-medium">Menu</summary>
          <div className="max-h-[70dvh] overflow-y-auto px-4 pb-4">
            <DocsNav groups={nav} />
          </div>
        </details>
      </header>
      <div className="mx-auto grid max-w-[1400px] grid-cols-1 gap-x-10 px-4 sm:px-6 lg:grid-cols-[240px_minmax(0,1fr)]">
        <aside className="sticky top-16 hidden h-[calc(100dvh-4rem)] overflow-y-auto border-r py-8 pr-6 lg:block">
          <DocsNav groups={nav} />
        </aside>
        {children}
      </div>
    </div>
  );
}
