"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { saveProgress } from "@/app/servers/[guildId]/progression/actions";
import { Sparkles, Star, Users, Wallet, Zap, ShieldX } from "runeicons-react";
import { Empty } from "@/components/kit/empty";
import { Pill } from "@/components/kit/pill";
import { Section } from "@/components/kit/section";
import { StatTiles } from "@/components/kit/stat-tiles";
import { TINT } from "@/components/kit/tint";
import { Person } from "@/components/dashboard/person";
import { SaveBar } from "@/components/settings/save-bar";
import { SettingGroup, SettingRow } from "@/components/settings/setting-row";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { memberAvatarUrl } from "@/lib/discord-guilds";
import { number, short } from "@/lib/format";
import { PROGRESS_LIMITS, levelRewardFor, type Progress, type ProgressSettings } from "@/lib/panel-db/progress/progress-schema";

type NumberKey = { [K in keyof ProgressSettings]: ProgressSettings[K] extends number ? K : never }[keyof ProgressSettings];

const settingsOf = (progress: Progress): ProgressSettings => ({
  enabled: progress.enabled,
  messageXp: progress.messageXp,
  messageCooldownSeconds: progress.messageCooldownSeconds,
  voiceXp: progress.voiceXp,
  reactionXp: progress.reactionXp,
  decayPercent: progress.decayPercent,
  dailyXpCap: progress.dailyXpCap,
  levelRewardBp: progress.levelRewardBp,
  levelRewardMin: progress.levelRewardMin,
  levelRewardMax: progress.levelRewardMax,
  rewardBudgetPermille: progress.rewardBudgetPermille,
  announceLevelUp: progress.announceLevelUp,
});

const same = (a: ProgressSettings, b: ProgressSettings) =>
  (Object.keys(a) as Array<keyof ProgressSettings>).every((key) => a[key] === b[key]);

/** One numeric setting: label, hint and a bounded number field. */
function NumberRow({
  label,
  hint,
  field,
  draft,
  onChange,
  unit,
}: Readonly<{
  label: string;
  hint: string;
  field: NumberKey;
  draft: ProgressSettings;
  onChange: (key: NumberKey, value: number) => void;
  unit?: string;
}>) {
  const limit = PROGRESS_LIMITS[field];

  return (
    <SettingRow label={label} hint={hint} htmlFor={field}>
      <Input
        id={field}
        type="number"
        inputMode="numeric"
        className="w-28 text-right tabular-nums"
        min={limit.min}
        max={limit.max}
        value={draft[field]}
        onChange={(event) => onChange(field, Number.isFinite(event.target.valueAsNumber) ? Math.trunc(event.target.valueAsNumber) : 0)}
      />
      {unit ? <span className="w-16 text-sm text-muted-foreground">{unit}</span> : null}
    </SettingRow>
  );
}

/** XP and levels: the switch, what each activity earns, the brakes against farming, what a level pays, and the best members. */
export function ProgressionView({ guildId, progress }: Readonly<{ guildId: string; progress: Progress }>) {
  const router = useRouter();
  const [saving, startSaving] = useTransition();
  const [draft, setDraft] = useState<ProgressSettings>(settingsOf(progress));
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const saved = settingsOf(progress);

  const [seen, setSeen] = useState(progress);
  if (seen !== progress) {
    const untouched = same(draft, settingsOf(seen));
    setSeen(progress);
    if (untouched) setDraft(settingsOf(progress));
  }

  const set = (key: NumberKey, value: number) => setDraft((current) => ({ ...current, [key]: value }));
  const dirty = !same(draft, saved);
  const canSave = draft.levelRewardMax >= draft.levelRewardMin;
  const reward = levelRewardFor(progress.reserve, draft);
  const budget = progress.budgetToday ?? Math.floor((progress.reserve * draft.rewardBudgetPermille) / 1000);

  function save() {
    setNotice(null);
    startSaving(async () => {
      const result = await saveProgress(guildId, draft);
      setNotice(result.ok ? { tone: "ok", text: "Saved. The bot applies it within 10 seconds." } : { tone: "error", text: result.message });
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <StatTiles
        tiles={[
          {
            icon: Users,
            tint: "blue",
            label: "Members with XP",
            value: number(progress.xpMembers),
            note: saved.enabled ? (
              <Pill tint="green" dot>
                Auto XP on
              </Pill>
            ) : (
              <Pill dot>Auto XP off</Pill>
            ),
          },
          { icon: Wallet, tint: "amber", label: "Reserve", value: short(progress.reserve) },
          { icon: Star, tint: "violet", label: "One level pays", value: short(reward) },
          { icon: Zap, tint: "teal", label: "Reward budget today", value: `${short(progress.paidToday)} / ${short(budget)}` },
        ]}
      />

      <div className="grid items-start gap-4 xl:grid-cols-2">
        <div className="flex flex-col gap-4">
          <SettingGroup title="Switch" icon={Zap} tint="green">
            <SettingRow label="Earn XP automatically" hint="Events and quests give XP anyway" htmlFor="enabled">
              <Switch
                id="enabled"
                checked={draft.enabled}
                onCheckedChange={(enabled) => setDraft((current) => ({ ...current, enabled }))}
              />
            </SettingRow>
            <SettingRow label="Announce level ups" hint="In the channel they wrote in" htmlFor="announce">
              <Switch
                id="announce"
                checked={draft.announceLevelUp}
                onCheckedChange={(announceLevelUp) => setDraft((current) => ({ ...current, announceLevelUp }))}
              />
            </SettingRow>
          </SettingGroup>

          <SettingGroup title="What activity earns" icon={Sparkles} tint="teal" description="Per gain, before decay">
            <NumberRow label="Message" hint="Once per cooldown" field="messageXp" draft={draft} onChange={set} unit="XP" />
            <NumberRow
              label="Message cooldown"
              hint="Between counted messages"
              field="messageCooldownSeconds"
              draft={draft}
              onChange={set}
              unit="seconds"
            />
            <NumberRow
              label="Voice"
              hint="Per minute, with someone, not AFK"
              field="voiceXp"
              draft={draft}
              onChange={set}
              unit="XP / min"
            />
            <NumberRow label="Reaction" hint="At most every 30 s" field="reactionXp" draft={draft} onChange={set} unit="XP" />
          </SettingGroup>
        </div>
        <div className="flex flex-col gap-4">
          <SettingGroup title="Against farming" icon={ShieldX} tint="rose">
            <NumberRow label="Decay" hint="Each gain worth less, floor 20%" field="decayPercent" draft={draft} onChange={set} unit="%" />
            <NumberRow label="Daily cap" hint="0 = no cap" field="dailyXpCap" draft={draft} onChange={set} unit="XP / day" />
          </SettingGroup>

          <SettingGroup title="What a level pays" icon={Wallet} tint="amber" description="Taken from the reserve">
            <NumberRow
              label="Share of the reserve"
              hint="Basis points, 2 = 0.02%"
              field="levelRewardBp"
              draft={draft}
              onChange={set}
              unit="bp"
            />
            <NumberRow label="At least" hint="Minimum per level" field="levelRewardMin" draft={draft} onChange={set} unit="coins" />
            <NumberRow label="At most" hint="Maximum per level" field="levelRewardMax" draft={draft} onChange={set} unit="coins" />
            <NumberRow
              label="Daily reward budget"
              hint="Shared by levels, quests, jobs"
              field="rewardBudgetPermille"
              draft={draft}
              onChange={set}
              unit="‰ / day"
            />
          </SettingGroup>
        </div>
      </div>

      <Section icon={Star} tint="amber" title="Top members" flush>
        {progress.top.length === 0 ? (
          <Empty icon={Sparkles} tint="teal" title="Nobody has XP yet" />
        ) : (
          <ol className="divide-y">
            {progress.top.map((member, index) => (
              <li key={member.memberId} className="grid grid-cols-[2rem_minmax(0,1fr)_5rem_6rem] items-center gap-3 px-4 py-2.5">
                <span
                  className={`grid size-6 place-items-center rounded-full text-xs font-semibold ${index < 3 ? TINT[index === 0 ? "amber" : index === 1 ? "neutral" : "rose"].tile : "text-muted-foreground"}`}
                >
                  {index + 1}
                </span>
                <Person
                  name={member.name ?? `Member …${member.memberId.slice(-4)}`}
                  avatarUrl={memberAvatarUrl(member.memberId, member.avatar)}
                />
                <Pill tint="teal">Lv {member.level}</Pill>
                <span className="text-right text-sm tabular-nums">{number(member.xp)} XP</span>
              </li>
            ))}
          </ol>
        )}
      </Section>

      <SaveBar
        dirty={dirty}
        busy={saving}
        notice={notice}
        canSave={canSave}
        onSave={save}
        onCancel={() => {
          setDraft(saved);
          setNotice(null);
        }}
      />
    </div>
  );
}
