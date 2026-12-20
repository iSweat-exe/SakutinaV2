import { GuildPage } from "@/v2/guild-page";
import { getTickets } from "@/lib/panel-db/tools/tools";
import { TicketsView } from "./tickets-view";

/** Private help channels opened by members: setup and the latest tickets. Reads cookies: render it inside <Suspense>. */
export function TicketsData({ params }: Readonly<{ params: Promise<{ guildId: string }> }>) {
  return (
    <GuildPage params={params} title="Tickets" header={false} description={() => ""} load={getTickets}>
      {(tickets, { guildId, serverName }) => <TicketsView guildId={guildId} serverName={serverName} tickets={tickets} />}
    </GuildPage>
  );
}
