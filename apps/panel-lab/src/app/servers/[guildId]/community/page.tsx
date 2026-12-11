import type { Metadata } from "next";
import { CommunityView } from "@/components/community/community-view";
import { PageShell } from "@/components/shell/page-shell";
import { getCommunity } from "@/lib/panel-db/community/community";

export const metadata: Metadata = { title: "Community tools" };

export default function CommunityPage({ params }: PageProps<"/servers/[guildId]/community">) {
  return (
    <PageShell title="Community tools" params={params}>
      {async (guildId) => <CommunityView guildId={guildId} community={await getCommunity(guildId)} />}
    </PageShell>
  );
}
