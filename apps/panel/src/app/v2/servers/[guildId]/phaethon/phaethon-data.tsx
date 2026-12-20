import { GuildPage } from "@/v2/guild-page";
import { getPhaethon } from "@/lib/panel-db/phaethon/phaethon";
import { PhaethonView } from "./phaethon-view";

/** Accounts that look suspicious, scored as they join. Reads cookies: render it inside <Suspense>. */
export function PhaethonData({ params }: Readonly<{ params: Promise<{ guildId: string }> }>) {
  return (
    <GuildPage
      params={params}
      title="Phaethon"
      description={(serverName) => `${serverName} · Accounts that look suspicious, scored as they join`}
      load={getPhaethon}
    >
      {(phaethon, { guildId }) => <PhaethonView guildId={guildId} phaethon={phaethon} />}
    </GuildPage>
  );
}
