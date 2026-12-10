"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { saveQuestSettings } from "@/app/servers/[guildId]/quests/actions";
import { SaveBar } from "@/components/settings/save-bar";
import { SettingGroup, SettingRow } from "@/components/settings/setting-row";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { number, short } from "@/lib/format";
import { COMMUNITY_MINT_BP, type ProgressFeatures } from "@/lib/panel-db/achievements/achievements-schema";
import type { Quests } from "@/lib/panel-db/quests/quests-schema";

const ZONES = ["Europe/Paris", "Europe/London", "Europe/Brussels", "Europe/Zurich", "America/Montreal", "America/New_York", "America/Los_Angeles", "Africa/Casablanca", "Africa/Abidjan", "Asia/Tokyo", "Australia/Sydney", "UTC"];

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
      const result = await saveQuestSettings(guildId, { questsEnabled: draft.enabled, timezone: draft.timezone, communityMintBp: draft.bp });
      setNotice(result.ok ? { tone: "ok", text: "Saved." } : { tone: "error", text: result.message });
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            Quests
            <Badge variant={saved.enabled ? "default" : "secondary"}>{saved.enabled ? "On" : "Off"}</Badge>
          </CardTitle>
          <CardDescription>
            Each member gets 3 daily and 3 weekly quests, paid from the reserve within the daily reward budget. The community also works on one quest a week: when it is done, new money enters the reserve (the only way this game creates money), and the server redistributes it through salaries, levels and rewards.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 text-sm sm:grid-cols-3">
          <Figure label="Money supply" value={short(quests.moneySupply)} />
          <Figure label="Cap per week" value={short(cap)} />
          <Figure label="Created in the last 7 days" value={short(quests.minted7d)} />
        </CardContent>
      </Card>

      <SettingGroup title="Settings">
        <SettingRow label="Open quests" hint="Off by default. Counters keep running either way." htmlFor="quests-enabled">
          <Switch id="quests-enabled" checked={draft.enabled} onCheckedChange={(enabled) => setDraft((value) => ({ ...value, enabled }))} />
        </SettingRow>
        <SettingRow label="Server time zone" hint="Daily quests renew at midnight in this zone, weekly ones on Monday midnight." htmlFor="quests-zone">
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
        <SettingRow label="Weekly creation cap" hint={`Most money a finished community quest may add to the reserve over 7 days, in basis points of the money supply (${COMMUNITY_MINT_BP.min}–${COMMUNITY_MINT_BP.max}). 0 creates nothing.`} htmlFor="quests-bp">
          <Input
            id="quests-bp"
            type="number"
            inputMode="numeric"
            className="w-28 text-right tabular-nums"
            min={COMMUNITY_MINT_BP.min}
            max={COMMUNITY_MINT_BP.max}
            value={draft.bp}
            onChange={(event) => setDraft((value) => ({ ...value, bp: Number.isFinite(event.target.valueAsNumber) ? Math.trunc(event.target.valueAsNumber) : 0 }))}
          />
          <span className="w-16 text-sm text-muted-foreground">bp</span>
        </SettingRow>
      </SettingGroup>

      <Card>
        <CardHeader>
          <CardTitle>Community quest this week</CardTitle>
          <CardDescription>Week of {quests.weekStart}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 text-sm">
          {current ? (
            <>
              <div className="flex items-center justify-between gap-3">
                <div className="flex flex-col">
                  <span className="font-medium">{current.name ?? current.questId}</span>
                  <span className="text-muted-foreground">{current.description}</span>
                </div>
                {current.doneAt ? <Badge>Done · +{short(current.minted)}</Badge> : <Badge variant="secondary">In progress</Badge>}
              </div>
              <Progress value={Math.min(100, (current.progress / current.goal) * 100)} />
              <span className="tabular-nums text-muted-foreground">
                {number(Math.min(current.progress, current.goal))} / {number(current.goal)} · {number(current.contributors)} contributors
              </span>
            </>
          ) : (
            <p className="text-muted-foreground">No member has contributed yet this week.</p>
          )}
        </CardContent>
      </Card>

      <Card className="gap-0 py-0">
        <CardHeader className="border-b py-4">
          <CardTitle>Previous weeks</CardTitle>
        </CardHeader>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Week</TableHead>
              <TableHead>Quest</TableHead>
              <TableHead className="text-right">Progress</TableHead>
              <TableHead className="text-right">Money created</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {quests.history.length === 0 ? (
              <TableRow>
                <TableCell colSpan={4} className="text-muted-foreground">Nothing yet.</TableCell>
              </TableRow>
            ) : (
              quests.history.map((row) => (
                <TableRow key={row.weekStart}>
                  <TableCell>{row.weekStart}</TableCell>
                  <TableCell>{row.name ?? row.questId}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {number(Math.min(row.progress, row.goal))} / {number(row.goal)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{row.doneAt ? short(row.minted) : "—"}</TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </Card>

      <SaveBar dirty={dirty} busy={saving} notice={notice} canSave onSave={save} onCancel={() => { setDraft(saved); setNotice(null); }} />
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
