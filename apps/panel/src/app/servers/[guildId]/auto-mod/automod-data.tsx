import { getAutomodPage } from "@/lib/panel-db/automod/automod";
import { GuildPage } from "@/v2/guild-page";
import { AutomodView } from "./automod-view";

/** The message filters of the server. Reads cookies: render it inside <Suspense>. */
export function AutomodData({ params }: Readonly<{ params: Promise<{ guildId: string }> }>) {
  return (
    <GuildPage params={params} title="Auto-Mod" header={false} description={() => ""} load={getAutomodPage}>
      {(page, { guildId, serverName }) => <AutomodView key={guildId} guildId={guildId} serverName={serverName} initial={page} />}
    </GuildPage>
  );
}
