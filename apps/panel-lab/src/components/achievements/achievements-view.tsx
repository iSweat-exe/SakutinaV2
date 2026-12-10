"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { saveAnnounceChannel } from "@/app/servers/[guildId]/achievements/actions";
import { AchievementList } from "@/components/achievements/achievement-list";
import { SaveBar } from "@/components/settings/save-bar";
import { SettingGroup, SettingRow } from "@/components/settings/setting-row";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { number } from "@/lib/format";
import type { AchievementBoard, MemberAchievement, ProgressFeatures } from "@/lib/panel-db/achievements/achievements-schema";

const NO_CHANNEL = "none";

/** Management side: where the bot celebrates achievements, and the whole catalogue with how many members have each. */
export function AchievementsView({ guildId, board, features }: Readonly<{ guildId: string; board: AchievementBoard<MemberAchievement>; features: ProgressFeatures }>) {
  const router = useRouter();
  const [saving, startSaving] = useTransition();
  const saved = features.announceChannelId ?? NO_CHANNEL;
  const [channel, setChannel] = useState(saved);
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  function save() {
    setNotice(null);
    startSaving(async () => {
      const result = await saveAnnounceChannel(guildId, channel === NO_CHANNEL ? null : channel);
      setNotice(result.ok ? { tone: "ok", text: "Saved." } : { tone: "error", text: result.message });
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <SettingGroup title="Announcements" description={`${number(board.items.length)} achievements, ${number(board.members)} members. Rewards come from the reserve, within the daily budget.`}>
        <SettingRow label="Announce channel" htmlFor="announce-channel" hint="Where the bot says that someone unlocked an achievement. Without one, nothing is posted: members still see it with /me achievements.">
          <Select value={channel} onValueChange={setChannel}>
            <SelectTrigger id="announce-channel" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NO_CHANNEL}>None</SelectItem>
              {features.textChannels.map((item) => (
                <SelectItem key={item.id} value={item.id}>
                  #{item.name}
                  {item.category ? ` · ${item.category}` : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </SettingRow>
      </SettingGroup>

      <AchievementList items={board.items} members={board.members} />

      <SaveBar dirty={channel !== saved} busy={saving} notice={notice} canSave onSave={save} onCancel={() => { setChannel(saved); setNotice(null); }} />
    </div>
  );
}
