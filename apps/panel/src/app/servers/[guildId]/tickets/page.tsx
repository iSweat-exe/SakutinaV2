import type { Metadata } from "next";
import { TicketsView } from "@/components/tools/tickets-view";
import { PageShell } from "@/components/shell/page-shell";
import { getTickets } from "@/lib/panel-db/tools/tools";

export const metadata: Metadata = { title: "Tickets" };

export default function Page({ params }: PageProps<"/servers/[guildId]/tickets">) {
  return (
    <PageShell title="Tickets" params={params}>
      {async (guildId) => <TicketsView guildId={guildId} tickets={await getTickets(guildId)} />}
    </PageShell>
  );
}
