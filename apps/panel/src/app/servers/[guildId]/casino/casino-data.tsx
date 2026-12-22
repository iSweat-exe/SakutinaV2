import { GuildPage } from "@/v2/guild-page";
import { getCasino } from "@/lib/panel-db/casino/casino";
import { getEconomy } from "@/lib/panel-db/economy/economy";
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
        const [casino, modules, account] = await Promise.all([
          getCasino(guildId),
          getModules(guildId),
          // Secondary figure: the games still show without it.
          getEconomy(guildId)
            .then((economy) => economy.pools.casino)
            .catch(() => null),
        ]);
        return { casino, modules, account };
      }}
    >
      {({ casino, modules, account }, { guildId, serverName }) => (
        <CasinoView guildId={guildId} serverName={serverName} casino={casino} modules={modules} account={account} />
      )}
    </GuildPage>
  );
}
