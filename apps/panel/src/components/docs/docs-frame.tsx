import type { ReactNode } from "react";
import { COMMAND_GROUPS } from "@/content/docs/commands";
import { DOC_GROUPS, hrefOf } from "@/content/docs";
import { DocsShell, type NavGroup, type SearchEntry } from "./docs-shell";

const NAV: readonly NavGroup[] = DOC_GROUPS.map((group) => ({
  label: group.label,
  pages: group.pages.map((page) => ({ href: hrefOf(page), title: page.title })),
}));

// Pages first: they are what an empty search shows.
const SEARCH: readonly SearchEntry[] = [
  ...DOC_GROUPS.flatMap((group) => group.pages.map((page) => ({ href: hrefOf(page), label: page.title, group: "Page" }))),
  ...COMMAND_GROUPS.flatMap((group) =>
    group.rows.flatMap((row) =>
      row.chips.map((chip) => ({ href: `/docs/commands?q=${encodeURIComponent(chip)}`, label: chip, group: group.title })),
    ),
  ),
  ...DOC_GROUPS.flatMap((group) =>
    group.pages.flatMap((page) =>
      page.sections.map((section) => ({ href: `${hrefOf(page)}#${section.id}`, label: section.title, group: page.title })),
    ),
  ),
];

export const DocsFrame = ({ children }: Readonly<{ children: ReactNode }>) => (
  <DocsShell groups={NAV} entries={SEARCH}>
    {children}
  </DocsShell>
);
