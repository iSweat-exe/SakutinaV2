import { EmptyState, Meter, Section, Tag, Tile } from "@/v2";
import { GuildPage } from "@/v2/guild-page";
import { getMyAchievements } from "@/lib/panel-db/achievements/achievements";
import { acquisitionPercent } from "@/lib/panel-db/achievements/achievements-schema";

const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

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
            <div className="mods">
              {board.items.map((item) => {
                const done = item.unlockedAt !== null;
                const goal = item.threshold ?? 0;
                return (
                  <div className="mod" key={item.id} style={{ alignItems: "flex-start" }}>
                    <Tile icon={done ? "check" : item.secret ? "info" : "lock"} accent={done} />
                    <span className="grow">
                      <b>{item.name}</b>
                      <small>{item.description}</small>
                      <span className="tags" style={{ marginTop: 8 }}>
                        <Tag icon="star">{item.xp.toLocaleString("en-GB")} XP</Tag>
                        <Tag icon="coins">{item.coins.toLocaleString("en-GB")}</Tag>
                        {item.secret && <Tag>Secret</Tag>}
                        <span className="when">{acquisitionPercent(item.unlocked, board.members)}% of members</span>
                      </span>
                      {!done && goal > 0 && (
                        <div style={{ marginTop: 8 }}>
                          <Meter value={item.progress ?? 0} max={goal} label={`Progress for ${item.name}`} />
                        </div>
                      )}
                      {done && item.unlockedAt && (
                        <span className="when" style={{ display: "block", marginTop: 8 }}>
                          Unlocked {day(item.unlockedAt)}
                        </span>
                      )}
                    </span>
                  </div>
                );
              })}
            </div>
          </Section>
        )
      }
    </GuildPage>
  );
}
