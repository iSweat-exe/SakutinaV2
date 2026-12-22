import { DocsFrame } from "@/components/docs/docs-frame";

/** Legal pages: public, in the documentation's frame. */
export default function LegalLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <DocsFrame>{children}</DocsFrame>;
}
