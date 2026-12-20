import { GuildPage } from "@/v2/guild-page";
import { getPhaethon } from "@/lib/panel-db/phaethon/phaethon";
import { getPhaethonTrust, getProfileMix } from "@/lib/panel-db/phaethon-trust/phaethon-trust";
import { PhaethonView } from "./phaethon-view";

/** Accounts that look suspicious, scored as they join. Reads cookies: render it inside <Suspense>. */
export function PhaethonData({ params }: Readonly<{ params: Promise<{ guildId: string }> }>) {
  return (
    <GuildPage
      params={params}
      title="Phaethon"
      description={(serverName) => `${serverName} · Accounts that look suspicious, scored as they join`}
      load={async (guildId) => {
        const [phaethon, trust, mix] = await Promise.all([getPhaethon(guildId), getPhaethonTrust(guildId), getProfileMix(guildId)]);

        return { phaethon, trust, mix };
      }}
    >
      {({ phaethon, trust, mix }, { guildId }) => <PhaethonView guildId={guildId} phaethon={phaethon} trust={trust} mix={mix} />}
    </GuildPage>
  );
}
