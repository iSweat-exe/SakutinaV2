import { GuildPage } from "@/v2/guild-page";
import { getAntiNuke } from "@/lib/panel-db/anti-nuke/anti-nuke";
import { AntiNukeView } from "./anti-nuke-view";

/** Protection against a compromised administrator or bot. Reads cookies: render it inside <Suspense>. */
export function AntiNukeData({ params }: Readonly<{ params: Promise<{ guildId: string }> }>) {
  return (
    <GuildPage params={params} title="Anti-Nuke" header={false} description={() => ""} load={getAntiNuke}>
      {(antiNuke, { guildId, serverName }) => <AntiNukeView guildId={guildId} serverName={serverName} antiNuke={antiNuke} />}
    </GuildPage>
  );
}
