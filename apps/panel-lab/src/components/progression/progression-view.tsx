"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { saveProgress } from "@/app/servers/[guildId]/progression/actions";
import { Person } from "@/components/dashboard/person";
import { SaveBar } from "@/components/settings/save-bar";
import { SettingGroup, SettingRow } from "@/components/settings/setting-row";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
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

const same = (a: ProgressSettings, b: ProgressSettings) => (Object.keys(a) as Array<keyof ProgressSettings>).every((key) => a[key] === b[key]);

/** One numeric setting: label, hint and a bounded number field. */
function NumberRow({ label, hint, field, draft, onChange, unit }: Readonly<{ label: string; hint: string; field: NumberKey; draft: ProgressSettings; onChange: (key: NumberKey, value: number) => void; unit?: string }>) {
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
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            Progression
            <Badge variant={saved.enabled ? "default" : "secondary"}>{saved.enabled ? "On" : "Off"}</Badge>
          </CardTitle>
          <CardDescription>
            Members earn XP by writing, talking in voice and reacting. Each level they reach pays a small share of the server reserve. No coin is created: it all comes from the reserve, within a daily budget.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 text-sm sm:grid-cols-4">
          <Figure label="Members with XP" value={number(progress.xpMembers)} />
          <Figure label="Reserve" value={short(progress.reserve)} />
          <Figure label="One level pays now" value={short(reward)} />
          <Figure label="Reward budget today" value={`${short(progress.paidToday)} / ${short(budget)}`} />
        </CardContent>
      </Card>

      <SettingGroup title="Switch">
        <SettingRow label="Earn XP automatically" hint="Off by default. Random events and quests give XP either way." htmlFor="enabled">
          <Switch id="enabled" checked={draft.enabled} onCheckedChange={(enabled) => setDraft((current) => ({ ...current, enabled }))} />
        </SettingRow>
        <SettingRow label="Announce level ups" hint="The bot says it in the channel where the member just wrote." htmlFor="announce">
          <Switch id="announce" checked={draft.announceLevelUp} onCheckedChange={(announceLevelUp) => setDraft((current) => ({ ...current, announceLevelUp }))} />
        </SettingRow>
      </SettingGroup>

      <SettingGroup title="What activity earns" description="XP of one gain, before the daily decay.">
        <NumberRow label="Message" hint="XP for a message, at most once per cooldown." field="messageXp" draft={draft} onChange={set} unit="XP" />
        <NumberRow label="Message cooldown" hint="Seconds between two messages that count." field="messageCooldownSeconds" draft={draft} onChange={set} unit="seconds" />
        <NumberRow label="Voice" hint="XP per minute in a voice channel with someone else, not deafened, not in the AFK channel." field="voiceXp" draft={draft} onChange={set} unit="XP / min" />
        <NumberRow label="Reaction" hint="XP for adding a reaction, at most once every 30 seconds." field="reactionXp" draft={draft} onChange={set} unit="XP" />
      </SettingGroup>

      <SettingGroup title="Against farming">
        <NumberRow label="Decay" hint="Each gain of the day from one source is worth this much less than the one before (never below 20 % of its base)." field="decayPercent" draft={draft} onChange={set} unit="%" />
        <NumberRow label="Daily cap" hint="Most automatic XP a member earns per day. 0 means no cap." field="dailyXpCap" draft={draft} onChange={set} unit="XP / day" />
      </SettingGroup>

      <SettingGroup title="What a level pays" description="Paid from the reserve once per level, never created.">
        <NumberRow label="Share of the reserve" hint="In basis points: 2 means 0.02 % of the reserve for each level reached." field="levelRewardBp" draft={draft} onChange={set} unit="bp" />
        <NumberRow label="At least" hint="A level always pays this much, reserve permitting." field="levelRewardMin" draft={draft} onChange={set} unit="coins" />
        <NumberRow label="At most" hint="No level pays more than this." field="levelRewardMax" draft={draft} onChange={set} unit="coins" />
        <NumberRow label="Daily reward budget" hint="Per mille of the reserve that levels, achievements, quests and jobs may pay together each day. Once spent, they pay nothing until tomorrow." field="rewardBudgetPermille" draft={draft} onChange={set} unit="‰ / day" />
      </SettingGroup>

      <Card className="gap-0 py-0">
        <CardHeader className="border-b py-4">
          <CardTitle>Top members</CardTitle>
        </CardHeader>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Member</TableHead>
              <TableHead className="text-right">Level</TableHead>
              <TableHead className="text-right">XP</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {progress.top.length === 0 ? (
              <TableRow>
                <TableCell colSpan={3} className="text-muted-foreground">Nobody has XP yet.</TableCell>
              </TableRow>
            ) : (
              progress.top.map((member) => (
                <TableRow key={member.memberId}>
                  <TableCell>
                    <Person name={member.name ?? `Member …${member.memberId.slice(-4)}`} avatarUrl={memberAvatarUrl(member.memberId, member.avatar)} />
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{member.level}</TableCell>
                  <TableCell className="text-right tabular-nums">{number(member.xp)}</TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </Card>

      <SaveBar dirty={dirty} busy={saving} notice={notice} canSave={canSave} onSave={save} onCancel={() => { setDraft(saved); setNotice(null); }} />
    </div>
  );
}

function Figure({ label, value }: Readonly<{ label: string; value: string }>) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-lg font-semibold tabular-nums">{value}</span>
    </div>
  );
}
