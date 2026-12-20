import { GuildPage } from "@/v2/guild-page";
import { getAchievements, getProgressFeatures } from "@/lib/panel-db/achievements/achievements";
import { AchievementsView } from "./achievements-view";

/** The catalogue and where the bot announces unlocks. Reads cookies: render it inside <Suspense>. */
export function AchievementsData({ params }: Readonly<{ params: Promise<{ guildId: string }> }>) {
  return (
    <GuildPage
      params={params}
      title="Achievements"
      header={false}
      description={() => ""}
      load={async (guildId) => {
        const [board, features] = await Promise.all([getAchievements(guildId), getProgressFeatures(guildId)]);
        return { board, features };
      }}
    >
      {({ board, features }, { guildId, serverName }) => (
        <AchievementsView guildId={guildId} serverName={serverName} board={board} features={features} />
      )}
    </GuildPage>
  );
}
