"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

export type NavEntry = Readonly<{ label: string; pages: ReadonlyArray<Readonly<{ slug: string; title: string }>> }>;

/** The left menu: groups of pages, the current one in the accent colour. */
export function DocsNav({ groups }: Readonly<{ groups: readonly NavEntry[] }>) {
  const pathname = usePathname();

  return (
    <nav aria-label="Documentation" className="flex flex-col gap-6 text-sm">
      {groups.map((group) => (
        <div key={group.label} className="flex flex-col gap-1.5 border-b pb-5 last:border-0">
          <p className="px-2 font-semibold">{group.label}</p>
          {group.pages.map((page) => {
            const href = `/docs/${page.slug}`;
            const current = pathname === href;

            return (
              <Link
                key={page.slug}
                href={href}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "rounded-md px-2 py-1.5 pointer-coarse:py-2.5 text-muted-foreground transition-colors hover:text-foreground",
                  current && "font-medium text-primary",
                )}
              >
                {page.title}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
