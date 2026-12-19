import { Check, CircleQuestionMark, Lock, Sparkles, Star, Wallet } from "runeicons-react";
import { Empty } from "@/components/kit/empty";
import { IconTile } from "@/components/kit/icon-tile";
import { Status } from "@/components/kit/status";
import { Progress } from "@/components/ui/progress";
import { number } from "@/lib/format";
import { acquisitionPercent, type MemberAchievement } from "@/lib/panel-db/achievements/achievements-schema";

/**
 * Every achievement with the share of the server's members that have it. In the member view (`mine`), also the
 * member's own progress and unlock date; a secret one stays "???" until unlocked.
 */
export function AchievementList({
  items,
  members,
  mine = false,
}: Readonly<{ items: readonly MemberAchievement[]; members: number; mine?: boolean }>) {
  if (items.length === 0) {
    return <Empty icon={Star} tint="amber" title="No achievements yet" hint="The bot publishes them at startup." />;
  }

  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {items.map((item) => {
        const percent = acquisitionPercent(item.unlocked, members);
        const done = item.unlockedAt !== null;
        const goal = item.threshold ?? 0;
        const progress = item.progress ?? 0;
        const locked = mine && !done;

        return (
          <div key={item.id} className={`flex flex-col gap-3 rounded-xl border bg-card p-4 ${locked ? "opacity-80" : ""}`}>
            <div className="flex items-start gap-3">
              <IconTile
                icon={done ? Check : item.secret && locked ? CircleQuestionMark : locked ? Lock : Star}
                tint={done ? "green" : "amber"}
                size="lg"
              />
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="flex items-center gap-2 font-medium">
                  <span className="truncate">{item.name}</span>
                  {item.secret ? <Status tint="violet">Secret</Status> : null}
                </span>
                <span className="line-clamp-2 text-xs text-muted-foreground">{item.description}</span>
              </div>
            </div>
            {mine && !done && goal > 0 ? (
              <div className="flex items-center gap-2">
                <Progress value={Math.min(100, (progress / goal) * 100)} />
                <span className="text-xs whitespace-nowrap tabular-nums text-muted-foreground">
                  {number(progress)}/{number(goal)}
                </span>
              </div>
            ) : null}
            {mine && done ? (
              <span className="text-xs text-tint-green">
                Unlocked {new Date(item.unlockedAt!).toLocaleDateString("en", { timeZone: "UTC" })}
              </span>
            ) : null}
            <div className="mt-auto flex flex-wrap items-center gap-1.5 border-t pt-3">
              <Status tint="violet">
                <Sparkles size={12} /> {number(item.xp)} XP
              </Status>
              <Status tint="amber">
                <Wallet size={12} /> {number(item.coins)}
              </Status>
              <span className="ml-auto text-xs tabular-nums text-muted-foreground">
                {percent}% · {number(item.unlocked)}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
