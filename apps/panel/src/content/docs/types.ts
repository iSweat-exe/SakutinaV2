import type { ReactNode } from "react";

/** One heading of a documentation page; it also feeds the "On this page" list. */
export type DocSection = Readonly<{ id: string; title: string; body: ReactNode }>;

export type DocPage = Readonly<{
  slug: string;
  title: string;
  /** Introductory line under the title, also used as the page description. */
  summary: string;
  sections: readonly DocSection[];
  /** Address of the page when it does not live under `/docs/`. */
  href?: string;
  /** A page drawn by its own component instead of sections (the command list). */
  custom?: ReactNode;
}>;

export type DocGroup = Readonly<{ label: string; pages: readonly DocPage[] }>;
