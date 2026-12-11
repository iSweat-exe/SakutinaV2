import type { Metadata } from "next";
import { PresenceView } from "@/components/presence/presence-view";
import { PageShell } from "@/components/shell/page-shell";
import { getPresence } from "@/lib/panel-db/presence/presence";

export const metadata: Metadata = { title: "Presence" };

export default function PresencePage({ params }: PageProps<"/servers/[guildId]/presence">) {
  return (
    <PageShell title="Presence" params={params}>
      {async (guildId) => <PresenceView presence={await getPresence(guildId, 14)} />}
    </PageShell>
  );
}
