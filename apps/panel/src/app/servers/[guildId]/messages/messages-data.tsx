import { GuildPage } from "@/v2/guild-page";
import { getCustomMessages } from "@/lib/panel-db/tools/tools";
import { MessagesView } from "./messages-view";

/** Automatic replies the bot sends when a message matches a trigger. Reads cookies: render it inside <Suspense>. */
export function MessagesData({ params }: Readonly<{ params: Promise<{ guildId: string }> }>) {
  return (
    <GuildPage
      params={params}
      title="Messages"
      description={(serverName) => `${serverName} · Automatic messages the bot sends for you`}
      load={getCustomMessages}
    >
      {(data, { guildId }) => (
        // A new key after a creation or a deletion rebuilds the view from the fresh list.
        <MessagesView key={data.items.map((item) => item.id).join(",")} guildId={guildId} data={data} />
      )}
    </GuildPage>
  );
}
