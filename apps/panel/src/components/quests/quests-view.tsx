"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { saveQuestSettings } from "@/app/servers/[guildId]/quests/actions";
import { ClipboardList, Clock, History, Star, Users, Wallet } from "runeicons-react";
import { Empty } from "@/components/kit/empty";
import { Status } from "@/components/kit/status";
import { Section } from "@/components/kit/section";
import { StatTiles } from "@/components/kit/stat-tiles";
import { SaveBar } from "@/components/settings/save-bar";
import { SettingGroup, SettingRow } from "@/components/settings/setting-row";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { number, short } from "@/lib/format";
import { COMMUNITY_MINT_BP, type ProgressFeatures } from "@/lib/panel-db/achievements/achievements-schema";
import type { Quests } from "@/lib/panel-db/quests/quests-schema";

const ZONES = [
  "Europe/Paris",
  "Europe/London",
  "Europe/Brussels",
  "Europe/Zurich",
  "America/Montreal",
  "America/New_York",
  "America/Los_Angeles",
  "Africa/Casablanca",
  "Africa/Abidjan",
  "Asia/Tokyo",
  "Australia/Sydney",
  "UTC",
];

/** Management side: switch the quests on, set the server time zone and the weekly cap of money community quests may create, and follow the community quest. */
export function QuestsView({ guildId, features, quests }: Readonly<{ guildId: string; features: ProgressFeatures; quests: Quests }>) {
  const router = useRouter();
  const [saving, startSaving] = useTransition();
  const saved = { enabled: features.questsEnabled, timezone: features.timezone, bp: features.communityMintBp };
  const [draft, setDraft] = useState(saved);
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const zones = ZONES.includes(saved.timezone) ? ZONES : [saved.timezone, ...ZONES];
  const dirty = draft.enabled !== saved.enabled || draft.timezone !== saved.timezone || draft.bp !== saved.bp;
  const cap = Math.floor((quests.moneySupply * draft.bp) / 10_000);
  const current = quests.current;

  function save() {
    setNotice(null);
    startSaving(async () => {
      const result = await saveQuestSettings(guildId, {
        questsEnabled: draft.enabled,
        timezone: draft.timezone,
        communityMintBp: draft.bp,
      });
      setNotice(result.ok ? { tone: "ok", text: "Saved." } : { tone: "error", text: result.message });
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <StatTiles
        tiles={[
          { icon: Wallet, tint: "amber", label: "Money supply", value: short(quests.moneySupply) },
          { icon: ClipboardList, tint: "teal", label: "Cap per week", value: short(cap) },
          {
            icon: Star,
            tint: "violet",
            label: "Created, 7 days",
            value: short(quests.minted7d),
            note: saved.enabled ? (
              <Status tint="green" dot>
                Quests on
              </Status>
            ) : (
              <Status dot>Quests off</Status>
            ),
          },
        ]}
      />

      <div className="grid items-start gap-4 xl:grid-cols-2">
        <SettingGroup title="Settings" icon={Clock} tint="blue">
          <SettingRow label="Open quests" hint="Counters run either way" htmlFor="quests-enabled">
            <Switch
              id="quests-enabled"
              checked={draft.enabled}
              onCheckedChange={(enabled) => setDraft((value) => ({ ...value, enabled }))}
            />
          </SettingRow>
          <SettingRow label="Server time zone" hint="Daily at midnight, weekly Monday" htmlFor="quests-zone">
            <Select value={draft.timezone} onValueChange={(timezone) => setDraft((value) => ({ ...value, timezone }))}>
              <SelectTrigger id="quests-zone" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {zones.map((zone) => (
                  <SelectItem key={zone} value={zone}>
                    {zone}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </SettingRow>
          <SettingRow
            label="Weekly creation cap"
            hint={`Basis points of supply, ${COMMUNITY_MINT_BP.min}–${COMMUNITY_MINT_BP.max}`}
            htmlFor="quests-bp"
          >
            <Input
              id="quests-bp"
              type="number"
              inputMode="numeric"
              className="w-28 text-right tabular-nums"
              min={COMMUNITY_MINT_BP.min}
              max={COMMUNITY_MINT_BP.max}
              value={draft.bp}
              onChange={(event) =>
                setDraft((value) => ({
                  ...value,
                  bp: Number.isFinite(event.target.valueAsNumber) ? Math.trunc(event.target.valueAsNumber) : 0,
                }))
              }
            />
            <span className="w-16 text-sm text-muted-foreground">bp</span>
          </SettingRow>
        </SettingGroup>

        <Section icon={Users} tint="violet" title="Community quest" hint={`Week of ${quests.weekStart}`}>
          {current ? (
            <div className="flex flex-col gap-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex flex-col">
                  <span className="font-medium">{current.name ?? current.questId}</span>
                  <span className="text-xs text-muted-foreground">{current.description}</span>
                </div>
                {current.doneAt ? (
                  <Status tint="green" dot>
                    Done +{short(current.minted)}
                  </Status>
                ) : (
                  <Status tint="amber" dot>
                    In progress
                  </Status>
                )}
              </div>
              <Progress value={Math.min(100, (current.progress / current.goal) * 100)} />
              <span className="text-xs tabular-nums text-muted-foreground">
                {number(Math.min(current.progress, current.goal))} / {number(current.goal)} · {number(current.contributors)} contributors
              </span>
            </div>
          ) : (
            <Empty icon={Users} tint="violet" title="No contribution yet" />
          )}
        </Section>
      </div>

      <Section icon={History} tint="blue" title="Previous weeks" flush>
        {quests.history.length === 0 ? (
          <Empty icon={History} tint="blue" title="Nothing yet" />
        ) : (
          <ul className="divide-y">
            {quests.history.map((row) => (
              <li key={row.weekStart} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                <span className="w-24 text-xs text-muted-foreground tabular-nums">{row.weekStart}</span>
                <span className="min-w-0 flex-1 truncate font-medium">{row.name ?? row.questId}</span>
                <span className="tabular-nums text-muted-foreground">
                  {number(Math.min(row.progress, row.goal))}/{number(row.goal)}
                </span>
                {row.doneAt ? <Status tint="green">+{short(row.minted)}</Status> : <Status>Missed</Status>}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <SaveBar
        dirty={dirty}
        busy={saving}
        notice={notice}
        canSave
        onSave={save}
        onCancel={() => {
          setDraft(saved);
          setNotice(null);
        }}
      />
    </div>
  );
}
