import { GuildPage } from "@/v2/guild-page";
import { getEconomy } from "@/lib/panel-db/economy/economy";
import { getTreasury } from "@/lib/panel-db/treasury/treasury";
import { BalanceView } from "./balance-view";

/** The server currency, its reserve and its rules. Reads cookies: render it inside <Suspense>. */
export function BalanceData({ params }: Readonly<{ params: Promise<{ guildId: string }> }>) {
  return (
    <GuildPage
      params={params}
      title="Balance"
      header={false}
      description={() => ""}
      load={async (guildId) => {
        const [economy, treasury] = await Promise.all([getEconomy(guildId), getTreasury(guildId)]);
        return { economy, treasury };
      }}
    >
      {({ economy, treasury }, { guildId, serverName }) => (
        <BalanceView guildId={guildId} serverName={serverName} economy={economy} treasury={treasury} />
      )}
    </GuildPage>
  );
}
