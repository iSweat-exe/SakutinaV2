import { EmptyState, Section } from "@/v2";
import { AchievementRows } from "@/v2/achievement-rows";
import { GuildPage } from "@/v2/guild-page";
import { getMyAchievements } from "@/lib/panel-db/achievements/achievements";

/** The signed-in member's own achievements (read-only). Reads cookies: render it inside <Suspense>. */
export function MyAchievementsData({ params }: Readonly<{ params: Promise<{ guildId: string }> }>) {
  return (
    <GuildPage
      params={params}
      scope="member"
      title="My achievements"
      load={getMyAchievements}
      description={(serverName, board) =>
        `${serverName} · ${board.items.filter((item) => item.unlockedAt !== null).length} of ${board.items.length} unlocked`
      }
    >
      {(board) =>
        board.items.length === 0 ? (
          <EmptyState icon="trophy" title="No achievements yet" hint="The bot publishes them at startup." />
        ) : (
          <Section title="Badges" caption="Secret achievements show their name once you have unlocked them.">
            <AchievementRows items={board.items} members={board.members} mine />
          </Section>
        )
      }
    </GuildPage>
  );
}
