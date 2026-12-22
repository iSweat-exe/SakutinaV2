import { EmptyState, KpiStrip, Section, Tag, Tile } from "@/v2";
import { GuildPage } from "@/v2/guild-page";
import { getMyAchievements } from "@/lib/panel-db/achievements/achievements";
import { acquisitionPercent, type MemberAchievement } from "@/lib/panel-db/achievements/achievements-schema";

const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const n = (value: number) => value.toLocaleString("en-GB");

function Badge({ item, members }: Readonly<{ item: MemberAchievement; members: number }>) {
  const done = item.unlockedAt !== null;
  const goal = item.threshold ?? 0;
  const percent = done ? 100 : goal > 0 ? Math.min(100, Math.floor(((item.progress ?? 0) / goal) * 100)) : 0;

  return (
    <li className={`mbc${done ? "" : " todo"}`}>
      <div className="mbh">
        <Tile icon={done ? "check" : item.secret ? "info" : "lock"} accent={done} />
        <b>{item.name}</b>
        {item.secret && <Tag>Secret</Tag>}
      </div>
      <p>{item.description}</p>
      <span className="tags">
        <Tag icon="star">{n(item.xp)} XP</Tag>
        <Tag icon="coins">{n(item.coins)}</Tag>
      </span>
      <div className="mbar2">
        <span className="trk" role="progressbar" aria-label={`Progress for ${item.name}`} aria-valuenow={percent}>
          <i style={{ width: `${percent}%` }} />
        </span>
        <span className="pct">{percent}%</span>
      </div>
      <small>
        {item.unlockedAt ? `Unlocked ${day(item.unlockedAt)}` : "Not unlocked yet"} · {acquisitionPercent(item.unlocked, members)}% of
        members
      </small>
    </li>
  );
}

/** The signed-in member's own achievements (read-only). Reads cookies: render it inside <Suspense>. */
export function MyAchievementsData({ params }: Readonly<{ params: Promise<{ guildId: string }> }>) {
  return (
    <GuildPage
      params={params}
      scope="member"
      title="My achievements"
      load={getMyAchievements}
      description={(serverName) => `${serverName} · Badges you can unlock`}
    >
      {(board) => {
        const unlocked = board.items.filter((item) => item.unlockedAt !== null);
        if (board.items.length === 0) {
          return <EmptyState icon="trophy" title="No achievements yet" hint="The bot publishes them at startup." />;
        }
        return (
          <>
            <KpiStrip
              items={[
                { label: "Unlocked", value: n(unlocked.length), context: `of ${n(board.items.length)} badges` },
                { label: "Completion", value: `${Math.round((unlocked.length / board.items.length) * 100)}%`, context: "of the catalogue" },
                { label: "XP earned", value: n(unlocked.reduce((sum, item) => sum + item.xp, 0)), context: "from your badges" },
                { label: "Coins earned", value: n(unlocked.reduce((sum, item) => sum + item.coins, 0)), context: "from your badges" },
              ]}
            />
            <Section title="Badges" caption="Secret achievements show their name once you have unlocked them.">
              <ul className="mbg">
                {board.items.map((item) => (
                  <Badge key={item.id} item={item} members={board.members} />
                ))}
              </ul>
            </Section>
          </>
        );
      }}
    </GuildPage>
  );
}
