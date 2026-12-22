import type { Metadata } from "next";
import { DocsFrame } from "@/components/docs/docs-frame";

export const metadata: Metadata = {
  title: { default: "Documentation", template: "%s · Sakutina docs" },
  description: "How to set up and use Sakutina, the Discord bot for economy, community and moderation.",
};

/** The documentation is public: no sign-in, no server data. */
export default function DocsLayout({ children }: LayoutProps<"/docs">) {
  return <DocsFrame>{children}</DocsFrame>;
}
