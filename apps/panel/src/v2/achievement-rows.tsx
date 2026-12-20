import { Meter, Tag, Tile } from "./primitives";
import { acquisitionPercent, type MemberAchievement } from "@/lib/panel-db/achievements/achievements-schema";

const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const n = (value: number) => value.toLocaleString("en-GB");

/**
 * The achievements with the share of members that have each. `mine` adds the signed-in member's own progress and unlock
 * date, and keeps a secret one at "???" until it is unlocked (the database already hides its name and metric).
 */
export function AchievementRows({
  items,
  members,
  mine = false,
}: Readonly<{ items: readonly MemberAchievement[]; members: number; mine?: boolean }>) {
  return (
    <div className="mods">
      {items.map((item) => {
        const done = item.unlockedAt !== null;
        const goal = item.threshold ?? 0;
        return (
          <div className="mod" key={item.id} style={{ alignItems: "flex-start" }}>
            <Tile icon={done ? "check" : item.secret && mine ? "info" : mine ? "lock" : "trophy"} accent={done} />
            <span className="grow">
              <b>{item.name}</b>
              <small>{item.description}</small>
              <span className="tags" style={{ marginTop: 8 }}>
                <Tag icon="star">{n(item.xp)} XP</Tag>
                <Tag icon="coins">{n(item.coins)}</Tag>
                {item.secret && <Tag>Secret</Tag>}
                <span className="when">
                  {acquisitionPercent(item.unlocked, members)}% of members · {n(item.unlocked)}
                </span>
              </span>
              {mine && !done && goal > 0 && (
                <div style={{ marginTop: 8 }}>
                  <Meter value={item.progress ?? 0} max={goal} label={`Progress for ${item.name}`} />
                </div>
              )}
              {mine && item.unlockedAt && (
                <span className="when" style={{ display: "block", marginTop: 8 }}>
                  Unlocked {day(item.unlockedAt)}
                </span>
              )}
            </span>
          </div>
        );
      })}
    </div>
  );
}
