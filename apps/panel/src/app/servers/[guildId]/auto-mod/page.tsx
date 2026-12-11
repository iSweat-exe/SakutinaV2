import type { Metadata } from "next";
import { AutomodView } from "@/components/tools/automod-view";
import { PageShell } from "@/components/shell/page-shell";
import { getAutomod } from "@/lib/panel-db/tools/tools";

export const metadata: Metadata = { title: "Auto-Mod" };

export default function Page({ params }: PageProps<"/servers/[guildId]/auto-mod">) {
  return (
    <PageShell title="Auto-Mod" params={params}>
      {async (guildId) => <AutomodView guildId={guildId} automod={await getAutomod(guildId)} />}
    </PageShell>
  );
}
