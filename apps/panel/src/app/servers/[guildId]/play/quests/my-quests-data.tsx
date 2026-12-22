import { EmptyState, KpiStrip, Section, Tag, Tile } from "@/v2";
import { GuildPage } from "@/v2/guild-page";
import { getMyQuests } from "@/lib/panel-db/quests/quests";
import type { MyQuest } from "@/lib/panel-db/quests/quests-schema";

const n = (value: number) => value.toLocaleString("en-GB");

function Track({ value, max, label }: Readonly<{ value: number; max: number; label: string }>) {
  const percent = max > 0 ? Math.min(100, Math.floor((value / max) * 100)) : 0;
  return (
    <span className="mtrk">
      <span className="trk" role="progressbar" aria-label={label} aria-valuenow={percent}>
        <i style={{ width: `${percent}%` }} />
      </span>
      <span className="pct">
        {n(Math.min(value, max))}/{n(max)}
      </span>
    </span>
  );
}

function QuestRows({ quests }: Readonly<{ quests: readonly MyQuest[] }>) {
  return (
    <ul className="mql">
      {quests.map((quest) => {
        const done = quest.doneAt !== null;
        const name = quest.name ?? quest.questId;
        return (
          <li className="mqr" key={quest.questId}>
            <Tile icon={done ? "check" : "target"} accent={done} />
            <span className="grow">
              <b>{name}</b>
              <small>{quest.description}</small>
            </span>
            <span className="tags">
              <Tag tone="ac" icon="star">
                +{n(quest.xp)} XP
              </Tag>
              <Tag icon="coins">{n(quest.coins)}</Tag>
            </span>
            <Track value={quest.progress} max={quest.goal} label={`Progress for ${name}`} />
            <span className={`mst${done ? " done" : ""}`}>
              <i />
              {done ? "Done" : "Open"}
            </span>
          </li>
        );
      })}
    </ul>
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
      description={(serverName, quests) => (quests.enabled ? `${serverName} · Your goals right now` : `${serverName} · Quests are closed`)}
    >
      {(quests) => {
        const daily = quests.items.filter((quest) => quest.period === "daily");
        const weekly = quests.items.filter((quest) => quest.period === "weekly");
        const community = quests.community;

        if (!quests.enabled)
          return <EmptyState icon="target" title="Quests are closed" hint="An administrator can open them from Modules." />;
        if (quests.items.length === 0 && !community)
          return <EmptyState icon="target" title="No quests yet" hint="Run /me quests in Discord." />;

        const open = quests.items.filter((quest) => quest.doneAt === null);
        const doneOf = (list: readonly MyQuest[]) => `${list.filter((quest) => quest.doneAt !== null).length}/${list.length}`;

        return (
          <>
            <KpiStrip
              items={[
                { label: "Done today", value: doneOf(daily), context: "daily quests" },
                { label: "Done this week", value: doneOf(weekly), context: "weekly quests" },
                { label: "XP left", value: n(open.reduce((sum, quest) => sum + quest.xp, 0)), context: "in your open quests" },
                { label: "Coins left", value: n(open.reduce((sum, quest) => sum + quest.coins, 0)), context: "in your open quests" },
              ]}
            />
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
                <ul className="mql">
                  <li className="mqr">
                    <Tile icon="users" accent={community.doneAt !== null} />
                    <span className="grow">
                      <b>{community.description}</b>
                      <small>Your share {n(community.mine)}</small>
                    </span>
                    <Track value={community.progress} max={community.goal} label="Community progress" />
                    <span className={`mst${community.doneAt ? " done" : ""}`}>
                      <i />
                      {community.doneAt ? "Done" : "Open"}
                    </span>
                  </li>
                </ul>
              </Section>
            )}
          </>
        );
      }}
    </GuildPage>
  );
}
