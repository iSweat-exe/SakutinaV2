import { commands } from "./commands";
import { community } from "./community";
import { customMessages } from "./custom-messages";
import { economy } from "./economy";
import { faq } from "./faq";
import { gettingStarted } from "./getting-started";
import { legalNotice, privacySummary, termsOfUse } from "./legal";
import { introduction } from "./introduction";
import { moderation } from "./moderation";
import { privacy } from "./privacy";
import { progression } from "./progression";
import { terms } from "./terms";
import type { DocGroup, DocPage } from "./types";

/** The documentation, in reading order: the menu, the search and the “Next page” link all follow it. */
export const DOC_GROUPS: readonly DocGroup[] = [
  { label: "Getting Started", pages: [introduction, gettingStarted, faq] },
  { label: "Features", pages: [economy, progression, moderation, community, customMessages] },
  { label: "Reference", pages: [commands] },
  { label: "Legal", pages: [legalNotice, termsOfUse, privacySummary] },
];

export const DOC_PAGES: readonly DocPage[] = DOC_GROUPS.flatMap((group) => group.pages);

/**
 * The long terms and privacy texts, outside the menu: the anti-bot verification page asks its visitors to read them
 * before consenting, and they detail what the short legal pages only summarise.
 */
export const DETAILED_PAGES: readonly DocPage[] = [terms, privacy];

export const docPage = (slug: string): DocPage | undefined => [...DOC_PAGES, ...DETAILED_PAGES].find((page) => page.slug === slug);

export const hrefOf = (page: DocPage) => page.href ?? `/docs/${page.slug}`;

export const groupOf = (page: DocPage) => DOC_GROUPS.find((group) => group.pages.includes(page))?.label ?? "Legal";

export function neighbours(slug: string): Readonly<{ previous: DocPage | null; next: DocPage | null }> {
  const index = DOC_PAGES.findIndex((page) => page.slug === slug);
  if (index < 0) return { previous: null, next: null };

  return { previous: DOC_PAGES[index - 1] ?? null, next: DOC_PAGES[index + 1] ?? null };
}
