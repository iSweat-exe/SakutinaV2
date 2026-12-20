import { GuildPage } from "@/v2/guild-page";
import { getRandomEvents } from "@/lib/panel-db/events/events";
import { EventsView } from "./events-view";

/** Small games the bot posts in a channel while members chat. Reads cookies: render it inside <Suspense>. */
export function EventsData({ params }: Readonly<{ params: Promise<{ guildId: string }> }>) {
  return (
    <GuildPage params={params} title="Random events" header={false} description={() => ""} load={getRandomEvents}>
      {(events, { guildId, serverName }) => <EventsView guildId={guildId} serverName={serverName} events={events} />}
    </GuildPage>
  );
}
