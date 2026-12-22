"use client";

import { useState } from "react";
import { saveAnnounceChannel } from "@/app/servers/[guildId]/achievements/actions";
import type { AchievementBoard, MemberAchievement, ProgressFeatures } from "@/lib/panel-db/achievements/achievements-schema";
import { acquisitionPercent } from "@/lib/panel-db/achievements/achievements-schema";
import { Dropdown, EmptyState, KpiStrip, PageHeader, SaveStatus, Section, Segmented, Tag, Tile, useAutoSave, type IconName } from "@/v2";

const NO_CHANNEL = "none";

const rarityOf = (percent: number) => (percent >= 50 ? "Common" : percent >= 20 ? "Uncommon" : percent >= 5 ? "Rare" : "Epic");
const n = (value: number) => value.toLocaleString("en-GB");

type Category = "chat" | "voice" | "eco" | "soc";

/** The category and icon of a badge follow the counter that unlocks it. */
const METRICS: Readonly<Record<string, readonly [Category, IconName]>> = {
  messages: ["chat", "message"],
  level: ["chat", "star"],
  voice_minutes: ["voice", "mic"],
  work: ["eco", "briefcase"],
  daily: ["eco", "sun"],
  daily_streak: ["eco", "bolt"],
  pay_sent: ["eco", "gift"],
  casino_plays: ["eco", "dice"],
  casino_wins: ["eco", "dice"],
  shop_buys: ["eco", "bag"],
  market_trades: ["eco", "chart"],
  coins_earned: ["eco", "coins"],
  reactions: ["soc", "heart"],
  events_won: ["soc", "sparkle"],
};

const CATEGORIES: ReadonlyArray<Readonly<{ value: "all" | Category; label: string }>> = [
  { value: "all", label: "All" },
  { value: "chat", label: "Chat" },
  { value: "voice", label: "Voice" },
  { value: "eco", label: "Economy" },
  { value: "soc", label: "Social" },
];

/** Where the bot celebrates unlocks (autosaved), and the whole catalogue with how many members have each badge. */
export function AchievementsView({
  guildId,
  serverName,
  board,
  features,
}: Readonly<{ guildId: string; serverName: string; board: AchievementBoard<MemberAchievement>; features: ProgressFeatures }>) {
  const [channel, setChannel] = useState(features.announceChannelId ?? NO_CHANNEL);
  const [category, setCategory] = useState<"all" | Category>("all");

  const state = useAutoSave(
    channel,
    async (value) => {
      const result = await saveAnnounceChannel(guildId, value === NO_CHANNEL ? null : value);
      if (!result.ok) throw new Error(result.message);
    },
    { label: "announce channel" },
  );

  const rows = board.items.map((item) => ({ item, percent: acquisitionPercent(item.unlocked, board.members) }));
  const rarest = rows.reduce<(typeof rows)[number] | null>((best, row) => (best === null || row.percent < best.percent ? row : best), null);
  const completion = rows.length === 0 ? 0 : Math.round(rows.reduce((sum, row) => sum + row.percent, 0) / rows.length);
  const unlocks = board.items.reduce((sum, item) => sum + item.unlocked, 0);
  const shown = rows.filter((row) => category === "all" || METRICS[row.item.metric ?? ""]?.[0] === category);

  return (
    <>
      <PageHeader title="Achievements" description={`${serverName} · Badges members can unlock`}>
        <SaveStatus state={state} />
      </PageHeader>
      <div className="pg-achk">
        <KpiStrip
          items={[
            { label: "Badges", value: n(board.items.length), context: `${n(board.items.filter((item) => item.secret).length)} secret` },
            { label: "Unlocked", value: n(unlocks), context: "by members" },
            {
              label: "Rarest",
              value: rarest ? (rarest.item.secret ? "Secret" : rarest.item.name) : "-",
              context: rarest ? `${rarest.percent}% of members` : "No badge yet",
            },
            { label: "Completion", value: `${completion}%`, context: "average per member" },
          ]}
        />
      </div>
      <section aria-label="Badges" style={{ display: "flex", flexDirection: "column", gap: 24 }}>
        <div className="sh">
          <div>
            <h2 className="t">Badges</h2>
            <p>Secret ones stay hidden from members until unlocked.</p>
          </div>
        </div>
        {board.items.length === 0 ? (
          <EmptyState icon="trophy" title="No achievements yet" hint="The bot publishes them at startup." />
        ) : (
          <>
            <div className="tbar">
              <Segmented label="Kind of badge" value={category} onChange={setCategory} options={CATEGORIES} />
            </div>
            <div className="bgrid">
              {shown.map(({ item, percent }) => (
                <div className="bdg" key={item.id}>
                  <div className="top">
                    <Tile icon={METRICS[item.metric ?? ""]?.[1] ?? "trophy"} accent />
                    <span className="grow">
                      <b>{item.name}</b>
                    </span>
                    <span className={`tag${percent >= 50 ? "" : percent >= 5 ? " ac" : " ep"}`}>{rarityOf(percent)}</span>
                  </div>
                  <p>{item.description}</p>
                  <span className="tags">
                    <Tag icon="star">{n(item.xp)} XP</Tag>
                    <Tag icon="coins">{n(item.coins)}</Tag>
                    {item.secret && <Tag>Secret</Tag>}
                  </span>
                  <div className="ft">
                    <span className="pb" role="img" aria-label={`${percent}% of members have it`}>
                      <i style={{ width: `${percent}%` }} />
                    </span>
                    <span className="mono">{percent}%</span>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </section>
      <Section title="Announcements" caption="Where the bot celebrates unlocks.">
        <div className="set">
          <span className="grow">
            <b>Announce channel</b>
            <small>Where unlocks are posted.</small>
          </span>
          <Dropdown
            label="Announce channel"
            value={channel}
            onChange={setChannel}
            options={[
              { value: NO_CHANNEL, label: "None" },
              ...features.textChannels.map((item) => ({ value: item.id, label: `#${item.name}`, hint: item.category ?? undefined })),
            ]}
          />
        </div>
      </Section>
    </>
  );
}
