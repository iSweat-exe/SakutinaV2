import type { Metadata } from "next";
import { ModerationView } from "@/components/moderation/moderation-view";
import { PageShell } from "@/components/shell/page-shell";
import { getModeration } from "@/lib/panel-db/moderation/moderation";

export const metadata: Metadata = { title: "Moderation" };

export default function ModerationPage({ params }: PageProps<"/servers/[guildId]/moderation">) {
  return (
    <PageShell title="Moderation" params={params}>
      {async (guildId) => <ModerationView guildId={guildId} moderation={await getModeration(guildId)} />}
    </PageShell>
  );
}
