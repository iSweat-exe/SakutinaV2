import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { number } from "@/lib/format";
import type { MyQuest, MyQuests } from "@/lib/panel-db/quests/quests-schema";

function QuestCard({ quest }: Readonly<{ quest: MyQuest }>) {
  const done = quest.doneAt !== null;

  return (
    <Card>
      <CardContent className="flex flex-col gap-3 py-1">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="font-medium">{quest.name ?? quest.questId}</span>
            <span className="text-sm text-muted-foreground">{quest.description}</span>
          </div>
          {done ? <Badge>Done</Badge> : null}
        </div>
        <Progress value={Math.min(100, (quest.progress / quest.goal) * 100)} />
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span className="tabular-nums">
            {number(quest.progress)} / {number(quest.goal)}
          </span>
          <span>
            Rewards {number(quest.xp)} XP and {number(quest.coins)} coins
          </span>
        </div>
      </CardContent>
    </Card>
  );
}

/** Member side (read-only): today's and this week's quests, and the member's share in the community quest. */
export function MyQuestsView({ quests }: Readonly<{ quests: MyQuests }>) {
  const daily = quests.items.filter((quest) => quest.period === "daily");
  const weekly = quests.items.filter((quest) => quest.period === "weekly");
  const community = quests.community;

  return (
    <div className="flex flex-col gap-6">
      {!quests.enabled ? <p className="text-sm text-muted-foreground">Quests are not open on this server.</p> : null}
      {quests.enabled && quests.items.length === 0 ? <p className="text-sm text-muted-foreground">Your quests appear once you do something that counts, or when you run /me quests in Discord.</p> : null}
      {[
        { title: "Today", items: daily },
        { title: "This week", items: weekly },
      ].map((group) =>
        group.items.length > 0 ? (
          <section key={group.title} className="flex flex-col gap-3">
            <h2 className="text-lg font-medium">{group.title}</h2>
            <div className="grid gap-3 md:grid-cols-3">
              {group.items.map((quest) => (
                <QuestCard key={quest.questId} quest={quest} />
              ))}
            </div>
          </section>
        ) : null,
      )}
      {community ? (
        <Card>
          <CardHeader>
            <CardTitle>Community quest</CardTitle>
            <CardDescription>{community.name ?? community.questId}: {community.description} When it is done, the reserve grows and the server shares it back through salaries, levels and rewards.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2 text-sm">
            <Progress value={Math.min(100, (community.progress / community.goal) * 100)} />
            <span className="tabular-nums text-muted-foreground">
              {number(Math.min(community.progress, community.goal))} / {number(community.goal)} · your share {number(community.mine)}
              {community.doneAt ? " · done this week" : ""}
            </span>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
