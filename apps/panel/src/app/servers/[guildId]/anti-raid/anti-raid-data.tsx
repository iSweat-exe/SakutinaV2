import { GuildPage } from "@/v2/guild-page";
import { getAntiRaid } from "@/lib/panel-db/anti-raid/anti-raid";
import { AntiRaidView } from "./anti-raid-view";

/** Protection against bursts of new accounts. Reads cookies: render it inside <Suspense>. */
export function AntiRaidData({ params }: Readonly<{ params: Promise<{ guildId: string }> }>) {
  return (
    <GuildPage params={params} title="Anti-Raid" header={false} description={() => ""} load={getAntiRaid}>
      {(antiRaid, { guildId, serverName }) => <AntiRaidView guildId={guildId} serverName={serverName} antiRaid={antiRaid} />}
    </GuildPage>
  );
}
