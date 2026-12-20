import { GuildPage } from "@/v2/guild-page";
import { getCasino } from "@/lib/panel-db/casino/casino";
import { getModules } from "@/lib/panel-db/modules/modules";
import { CasinoView } from "./casino-view";

/** Seven games, played with server coins. Reads cookies: render it inside <Suspense>. */
export function CasinoData({ params }: Readonly<{ params: Promise<{ guildId: string }> }>) {
  return (
    <GuildPage
      params={params}
      title="Casino"
      header={false}
      description={() => ""}
      load={async (guildId) => {
        const [casino, modules] = await Promise.all([getCasino(guildId), getModules(guildId)]);
        return { casino, modules };
      }}
    >
      {({ casino, modules }, { guildId, serverName }) => (
        <CasinoView guildId={guildId} serverName={serverName} casino={casino} modules={modules} />
      )}
    </GuildPage>
  );
}
