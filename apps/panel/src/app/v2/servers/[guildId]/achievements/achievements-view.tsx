"use client";

import { useState } from "react";
import { saveAnnounceChannel } from "@/app/servers/[guildId]/achievements/actions";
import type { AchievementBoard, MemberAchievement, ProgressFeatures } from "@/lib/panel-db/achievements/achievements-schema";
import { Dropdown, EmptyState, PageHeader, SaveStatus, Section, useAutoSave } from "@/v2";
import { AchievementRows } from "@/v2/achievement-rows";

const NO_CHANNEL = "none";

/** Where the bot celebrates unlocks (autosaved), and the whole catalogue with how many members have each badge. */
export function AchievementsView({
  guildId,
  serverName,
  board,
  features,
}: Readonly<{ guildId: string; serverName: string; board: AchievementBoard<MemberAchievement>; features: ProgressFeatures }>) {
  const [channel, setChannel] = useState(features.announceChannelId ?? NO_CHANNEL);

  const state = useAutoSave(
    channel,
    async (value) => {
      const result = await saveAnnounceChannel(guildId, value === NO_CHANNEL ? null : value);
      if (!result.ok) throw new Error(result.message);
    },
    { label: "announce channel" },
  );

  return (
    <>
      <PageHeader title="Achievements" description={`${serverName} · Badges members can unlock`}>
        <SaveStatus state={state} />
      </PageHeader>
      <Section
        title="Announcements"
        caption={`${board.items.length.toLocaleString("en-GB")} achievements · ${board.members.toLocaleString("en-GB")} members`}
      >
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
      <Section title="Badges" caption="Secret ones stay hidden from members until unlocked.">
        {board.items.length === 0 ? (
          <EmptyState icon="trophy" title="No achievements yet" hint="The bot publishes them at startup." />
        ) : (
          <AchievementRows items={board.items} members={board.members} />
        )}
      </Section>
    </>
  );
}
