import { Check, ClipboardList, Sparkles, Users, Wallet } from "runeicons-react";
import { Empty } from "@/components/kit/empty";
import { IconTile } from "@/components/kit/icon-tile";
import { Status } from "@/components/kit/status";
import { Section } from "@/components/kit/section";
import { Progress } from "@/components/ui/progress";
import { number } from "@/lib/format";
import type { MyQuest, MyQuests } from "@/lib/panel-db/quests/quests-schema";

function QuestCard({ quest }: Readonly<{ quest: MyQuest }>) {
  const done = quest.doneAt !== null;

  return (
    <div className={`flex flex-col gap-3 rounded-xl border bg-card p-4 ${done ? "border-tint-green/30" : ""}`}>
      <div className="flex items-start gap-3">
        <IconTile icon={done ? Check : ClipboardList} tint={done ? "green" : "teal"} />
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="font-medium">{quest.name ?? quest.questId}</span>
          <span className="text-xs text-muted-foreground">{quest.description}</span>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <Progress value={Math.min(100, (quest.progress / quest.goal) * 100)} />
        <span className="text-xs whitespace-nowrap tabular-nums text-muted-foreground">
          {number(quest.progress)}/{number(quest.goal)}
        </span>
      </div>
      <div className="flex gap-1.5">
        <Status tint="violet">
          <Sparkles size={12} /> {number(quest.xp)} XP
        </Status>
        <Status tint="amber">
          <Wallet size={12} /> {number(quest.coins)}
        </Status>
      </div>
    </div>
  );
}

/** Member side (read-only): today's and this week's quests, and the member's share in the community quest. */
export function MyQuestsView({ quests }: Readonly<{ quests: MyQuests }>) {
  const daily = quests.items.filter((quest) => quest.period === "daily");
  const weekly = quests.items.filter((quest) => quest.period === "weekly");
  const community = quests.community;

  return (
    <div className="flex flex-col gap-6">
      {!quests.enabled ? <Empty icon={ClipboardList} tint="neutral" title="Quests are closed" /> : null}
      {quests.enabled && quests.items.length === 0 ? (
        <Empty icon={ClipboardList} tint="teal" title="No quests yet" hint="Run /me quests in Discord." />
      ) : null}
      {[
        { title: "Today", items: daily },
        { title: "This week", items: weekly },
      ].map((group) =>
        group.items.length > 0 ? (
          <section key={group.title} className="flex flex-col gap-3">
            <h2 className="text-sm font-semibold text-muted-foreground">{group.title}</h2>
            <div className="grid gap-3 md:grid-cols-3">
              {group.items.map((quest) => (
                <QuestCard key={quest.questId} quest={quest} />
              ))}
            </div>
          </section>
        ) : null,
      )}
      {community ? (
        <Section icon={Users} tint="violet" title="Community quest" hint={community.name ?? community.questId}>
          <div className="flex flex-col gap-2">
            <p className="text-sm">{community.description}</p>
            <Progress value={Math.min(100, (community.progress / community.goal) * 100)} />
            <span className="text-xs tabular-nums text-muted-foreground">
              {number(Math.min(community.progress, community.goal))} / {number(community.goal)} · your share {number(community.mine)}
              {community.doneAt ? " · done" : ""}
            </span>
          </div>
        </Section>
      ) : null}
    </div>
  );
}
