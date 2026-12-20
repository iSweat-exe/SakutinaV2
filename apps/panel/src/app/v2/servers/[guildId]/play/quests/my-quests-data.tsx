import { EmptyState, Meter, Section, Tag, Tile } from "@/v2";
import { GuildPage } from "@/v2/guild-page";
import { getMyQuests } from "@/lib/panel-db/quests/quests";
import type { MyQuest } from "@/lib/panel-db/quests/quests-schema";

function QuestRows({ quests }: Readonly<{ quests: readonly MyQuest[] }>) {
  return (
    <div className="mods">
      {quests.map((quest) => {
        const done = quest.doneAt !== null;
        return (
          <div className="mod" key={quest.questId} style={{ alignItems: "flex-start" }}>
            <Tile icon={done ? "check" : "target"} accent={done} />
            <span className="grow">
              <b>{quest.name ?? quest.questId}</b>
              <small>{quest.description}</small>
              <span className="tags" style={{ marginTop: 8 }}>
                <Tag icon="star">{quest.xp.toLocaleString("en-GB")} XP</Tag>
                <Tag icon="coins">{quest.coins.toLocaleString("en-GB")}</Tag>
              </span>
              <div style={{ marginTop: 8 }}>
                <Meter value={quest.progress} max={quest.goal} label={`Progress for ${quest.name ?? quest.questId}`} />
              </div>
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** Today's and this week's quests of the signed-in member, and their share of the community quest. Reads cookies: render it inside <Suspense>. */
export function MyQuestsData({ params }: Readonly<{ params: Promise<{ guildId: string }> }>) {
  return (
    <GuildPage
      params={params}
      scope="member"
      title="My quests"
      load={getMyQuests}
      description={(serverName, quests) =>
        quests.enabled
          ? `${serverName} · ${quests.items.filter((quest) => quest.doneAt !== null).length} of ${quests.items.length} done`
          : `${serverName} · Quests are closed`
      }
    >
      {(quests) => {
        const daily = quests.items.filter((quest) => quest.period === "daily");
        const weekly = quests.items.filter((quest) => quest.period === "weekly");
        const community = quests.community;

        if (!quests.enabled)
          return <EmptyState icon="target" title="Quests are closed" hint="An administrator can open them from Modules." />;
        if (quests.items.length === 0 && !community)
          return <EmptyState icon="target" title="No quests yet" hint="Run /me quests in Discord." />;

        return (
          <>
            {daily.length > 0 && (
              <Section title="Today">
                <QuestRows quests={daily} />
              </Section>
            )}
            {weekly.length > 0 && (
              <Section title="This week">
                <QuestRows quests={weekly} />
              </Section>
            )}
            {community && (
              <Section title="Community quest" caption={community.name ?? community.questId}>
                <div className="mod" style={{ borderTop: 0, alignItems: "flex-start" }}>
                  <Tile icon="users" accent={community.doneAt !== null} />
                  <span className="grow">
                    <small>{community.description}</small>
                    <div style={{ marginTop: 8 }}>
                      <Meter value={Math.min(community.progress, community.goal)} max={community.goal} label="Community progress" />
                    </div>
                    <span className="when" style={{ display: "block", marginTop: 8 }}>
                      Your share {community.mine.toLocaleString("en-GB")}
                      {community.doneAt ? " · done" : ""}
                    </span>
                  </span>
                </div>
              </Section>
            )}
          </>
        );
      }}
    </GuildPage>
  );
}
