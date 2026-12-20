import { GuildPage } from "@/v2/guild-page";
import { getProgressFeatures } from "@/lib/panel-db/achievements/achievements";
import { getQuests } from "@/lib/panel-db/quests/quests";
import { QuestsView } from "./quests-view";

/** The quest switch, the server time zone, the weekly creation cap and the community quest. Reads cookies: render it inside <Suspense>. */
export function QuestsData({ params }: Readonly<{ params: Promise<{ guildId: string }> }>) {
  return (
    <GuildPage
      params={params}
      title="Quests"
      header={false}
      description={() => ""}
      load={async (guildId) => {
        const [features, quests] = await Promise.all([getProgressFeatures(guildId), getQuests(guildId)]);
        return { features, quests };
      }}
    >
      {({ features, quests }, { guildId, serverName }) => (
        <QuestsView guildId={guildId} serverName={serverName} features={features} quests={quests} />
      )}
    </GuildPage>
  );
}
