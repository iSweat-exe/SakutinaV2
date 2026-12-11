import type { Metadata } from "next";
import { InvitesView } from "@/components/invites/invites-view";
import { PageShell } from "@/components/shell/page-shell";
import { getInvites } from "@/lib/panel-db/invites/invites";

export const metadata: Metadata = { title: "Invites" };

export default function InvitesPage({ params }: PageProps<"/servers/[guildId]/invites">) {
  return (
    <PageShell title="Invites" params={params}>
      {async (guildId) => <InvitesView guildId={guildId} invites={await getInvites(guildId)} />}
    </PageShell>
  );
}
