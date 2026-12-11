import type { ReactNode } from "react";

/** One heading of a documentation page; it also feeds the "On this page" list. */
export type DocSection = Readonly<{ id: string; title: string; body: ReactNode }>;

export type DocPage = Readonly<{
  slug: string;
  title: string;
  /** Introductory line under the title, also used as the page description. */
  summary: string;
  sections: readonly DocSection[];
}>;

export type DocGroup = Readonly<{ label: string; pages: readonly DocPage[] }>;
