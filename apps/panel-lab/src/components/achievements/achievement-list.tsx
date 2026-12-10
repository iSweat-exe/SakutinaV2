import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { number } from "@/lib/format";
import { acquisitionPercent, type MemberAchievement } from "@/lib/panel-db/achievements/achievements-schema";

/**
 * Every achievement with the share of the server's members that have it. In the member view (`mine`), also the
 * member's own progress and unlock date; a secret one stays "???" until unlocked.
 */
export function AchievementList({ items, members, mine = false }: Readonly<{ items: readonly MemberAchievement[]; members: number; mine?: boolean }>) {
  if (items.length === 0) {
    return <p className="text-sm text-muted-foreground">No achievements yet. The bot publishes its catalogue when it starts.</p>;
  }

  return (
    <div className="grid gap-3 md:grid-cols-2">
      {items.map((item) => {
        const percent = acquisitionPercent(item.unlocked, members);
        const done = item.unlockedAt !== null;
        const goal = item.threshold ?? 0;
        const progress = item.progress ?? 0;

        return (
          <Card key={item.id} className={mine && !done ? "opacity-80" : undefined}>
            <CardContent className="flex flex-col gap-3 py-1">
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="font-medium">{item.name}</span>
                  <span className="text-sm text-muted-foreground">{item.description}</span>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  {mine && done ? <Badge>Unlocked</Badge> : null}
                  {item.secret ? <Badge variant="secondary">Secret</Badge> : null}
                </div>
              </div>
              {mine && !done && goal > 0 ? (
                <div className="flex flex-col gap-1">
                  <Progress value={Math.min(100, (progress / goal) * 100)} />
                  <span className="text-xs tabular-nums text-muted-foreground">
                    {number(progress)} / {number(goal)}
                  </span>
                </div>
              ) : null}
              {mine && done ? <span className="text-xs text-muted-foreground">Unlocked {new Date(item.unlockedAt!).toLocaleDateString("en")}</span> : null}
              <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
                <span>
                  Rewards {number(item.xp)} XP and {number(item.coins)} coins
                </span>
                <span className="tabular-nums">
                  {percent} % of members ({number(item.unlocked)})
                </span>
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
