import { GuildPage } from "@/v2/guild-page";
import { getAutomod } from "@/lib/panel-db/tools/tools";
import { AutomodView } from "./automod-view";

/** The message filters of the server. Reads cookies: render it inside <Suspense>. */
export function AutomodData({ params }: Readonly<{ params: Promise<{ guildId: string }> }>) {
  return (
    <GuildPage params={params} title="Auto-Mod" header={false} description={() => ""} load={getAutomod}>
      {(automod, { guildId, serverName }) => <AutomodView guildId={guildId} serverName={serverName} automod={automod} />}
    </GuildPage>
  );
}
