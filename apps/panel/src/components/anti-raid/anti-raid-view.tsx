"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { Clock, MessageCircleWarning, History, ShieldX, SlidersHorizontal, TriangleAlert, UserPlus, Users, Zap } from "runeicons-react";
import { IconTile } from "@/components/kit/icon-tile";
import { Pill } from "@/components/kit/pill";
import { Section } from "@/components/kit/section";
import { StatTiles } from "@/components/kit/stat-tiles";
import { askRaid, chooseAlertChannel, saveAntiRaid, type ActionError } from "@/app/servers/[guildId]/anti-raid/actions";

import { SaveBar } from "@/components/settings/save-bar";
import { SettingGroup, SettingRow, ValueText } from "@/components/settings/setting-row";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

import { Button } from "@/components/ui/button";

import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { timeAgo } from "@/lib/format";
import {
  LIMITS,
  RAID_ACTIONS,
  type AntiRaid,
  type AntiRaidSettings,
  type RaidAction,
  type RaidRecord,
} from "@/lib/panel-db/anti-raid/anti-raid-schema";
import { useReducedMotion } from "@/lib/use-reduced-motion";

const ACTION_LABELS: Record<RaidAction, string> = { watch: "Watch only", quarantine: "Quarantine", kick: "Kick", ban: "Ban" };

const ACTION_HINTS: Record<RaidAction, string> = {
  watch: "Report only, touch nobody.",
  quarantine: "Time out new joiners for 24 h.",
  kick: "Remove new joiners.",
  ban: "Ban new joiners, wipe the last hour.",
};

const PERMISSIONS: Record<RaidAction, string> = { watch: "", quarantine: "Timeout Members", kick: "Kick Members", ban: "Ban Members" };

const ERRORS: Record<ActionError, string> = {
  forbidden: "You no longer manage this server.",
  invalid: "That change was refused. Reload the page and try again.",
  unavailable: "The change could not be saved. Try again in a moment.",
};

const CHART = { joins: { label: "Joins", color: "var(--chart-1)" } } satisfies ChartConfig;

const NO_CHANNEL = "none";

function duration(from: string, to: string) {
  const seconds = Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 1000));
  return seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${String(seconds % 60).padStart(2, "0")} s`;
}

const same = (a: AntiRaidSettings, b: AntiRaidSettings) =>
  (Object.keys(a) as Array<keyof AntiRaidSettings>).every((key) => a[key] === b[key]);

/** Anti-Raid : état en direct, verrouillage, réglages (enregistrés explicitement) et historique. */
export function AntiRaidView({ guildId, antiRaid }: Readonly<{ guildId: string; antiRaid: AntiRaid }>) {
  const router = useRouter();
  const reduced = useReducedMotion();
  const [saving, startSaving] = useTransition();
  const [requesting, startRequest] = useTransition();
  const [draft, setDraft] = useState<AntiRaidSettings>(antiRaid.settings);
  const [channel, setChannel] = useState<string>(antiRaid.alertChannelId ?? NO_CHANNEL);
  const [confirming, setConfirming] = useState(false);
  const [notice, setNotice] = useState<{ tone: "error" | "ok"; text: string } | null>(null);
  const { active, pending, settings } = antiRaid;

  // Une nouvelle version des données (sondage ou enregistrement) remplace le brouillon seulement s'il n'a pas été touché.
  const [seen, setSeen] = useState(antiRaid);
  if (seen !== antiRaid) {
    const untouched = same(draft, seen.settings) && channel === (seen.alertChannelId ?? NO_CHANNEL);
    setSeen(antiRaid);
    if (untouched) {
      setDraft(antiRaid.settings);
      setChannel(antiRaid.alertChannelId ?? NO_CHANNEL);
    }
  }

  // Sondage : serré pendant un raid ou une demande en attente, sinon tranquille.
  useEffect(() => {
    const timer = setInterval(() => router.refresh(), active || pending ? 3000 : 20000);
    return () => clearInterval(timer);
  }, [router, active, pending]);

  const dirty = !same(draft, settings) || channel !== (antiRaid.alertChannelId ?? NO_CHANNEL);
  const set = <K extends keyof AntiRaidSettings>(key: K, value: AntiRaidSettings[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));

  function cancel() {
    setDraft(settings);
    setChannel(antiRaid.alertChannelId ?? NO_CHANNEL);
    setNotice(null);
  }

  function save() {
    setNotice(null);
    startSaving(async () => {
      const patch = Object.fromEntries(
        (Object.keys(draft) as Array<keyof AntiRaidSettings>).filter((key) => draft[key] !== settings[key]).map((key) => [key, draft[key]]),
      );
      let failure: ActionError | null = null;

      if (Object.keys(patch).length > 0) {
        const result = await saveAntiRaid(guildId, patch);
        if (!result.ok) failure = result.error;
      }

      if (!failure && channel !== (antiRaid.alertChannelId ?? NO_CHANNEL)) {
        const result = await chooseAlertChannel(guildId, channel === NO_CHANNEL ? null : channel);
        if (!result.ok) failure = result.error;
      }

      setNotice(failure ? { tone: "error", text: ERRORS[failure] } : { tone: "ok", text: "Saved. The bot applies it within 10 seconds." });
      router.refresh();
    });
  }

  function request(action: "start" | "end") {
    setConfirming(false);
    setNotice(null);
    startRequest(async () => {
      const result = await askRaid(guildId, action);
      if (!result.ok) {
        setNotice({
          tone: "error",
          text:
            result.error === "invalid"
              ? action === "start"
                ? "A raid is already in progress."
                : "There is no raid to end."
              : ERRORS[result.error],
        });
      }
      router.refresh();
    });
  }

  const now = Date.parse(antiRaid.generatedAt);
  const needs = [
    draft.action !== "watch" ? PERMISSIONS[draft.action] : null,
    draft.lockChannels ? "Manage Roles (on every channel)" : null,
    draft.raiseVerification ? "Manage Server" : null,
  ].filter(Boolean);
  const minutes = antiRaid.joinsPerMinute.map((joins, index) => ({
    label: index === antiRaid.joinsPerMinute.length - 1 ? "now" : `−${antiRaid.joinsPerMinute.length - 1 - index} min`,
    joins,
  }));
  const busy = saving || requesting;

  const ruleSummary =
    draft.action === "watch"
      ? `If ${draft.joinThreshold} accounts join within ${draft.windowSeconds} s, the bot reports a raid and touches nobody.`
      : `If ${draft.joinThreshold} accounts join within ${draft.windowSeconds} s, the bot will ${ACTION_LABELS[draft.action].toLowerCase()} every account that joins during the raid${draft.lockChannels ? ", lock the channels" : ""}${draft.raiseVerification ? " and raise the verification level" : ""}.`;

  return (
    <>
      {antiRaid.lastFailure ? (
        <Alert variant="destructive">
          <TriangleAlert />
          <AlertTitle>The last {antiRaid.lastFailure.action === "start" ? "lockdown" : "end of raid"} request failed</AlertTitle>
          <AlertDescription>{antiRaid.lastFailure.error ?? "The bot could not run it."}</AlertDescription>
        </Alert>
      ) : null}

      <Tabs defaultValue="live" className="gap-4">
        <TabsList>
          <TabsTrigger value="live">
            <Zap size={14} /> Live
          </TabsTrigger>
          <TabsTrigger value="settings">
            <SlidersHorizontal size={14} /> Settings
          </TabsTrigger>
          <TabsTrigger value="history">
            <History size={14} /> History
          </TabsTrigger>
        </TabsList>

        <TabsContent value="live" className="flex flex-col gap-4">
          <div
            className={`flex flex-col gap-4 rounded-xl border p-4 sm:flex-row sm:items-center ${active ? "border-tint-rose/40 bg-tint-rose/10" : settings.enabled ? "border-tint-green/30 bg-tint-green/10" : "bg-card"}`}
          >
            <IconTile icon={ShieldX} tint={active ? "rose" : settings.enabled ? "green" : "neutral"} size="lg" />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="font-display text-lg font-semibold">
                {active ? "Raid in progress" : settings.enabled ? "Protected" : "Protection is off"}
              </span>
              <span className="text-sm text-muted-foreground">
                {active
                  ? `Started ${timeAgo(new Date(active.startedAt), new Date(now))} · ${active.trigger === "manual" ? `by ${active.startedByName ?? "an admin"}` : "auto-detected"}`
                  : settings.enabled
                    ? `${draft.joinThreshold} joins in ${draft.windowSeconds} s · ${ACTION_LABELS[draft.action]}`
                    : "Joins are not watched."}
              </span>
            </div>
            {pending ? (
              <Pill tint="amber" dot>
                {pending.action === "start" ? "Lockdown requested" : "Ending requested"}
              </Pill>
            ) : null}
            {active ? (
              <Button variant="outline" disabled={busy || pending !== null} onClick={() => request("end")}>
                End raid
              </Button>
            ) : (
              <Button variant="destructive" disabled={busy || pending !== null} onClick={() => setConfirming(true)}>
                <Zap size={16} /> Lock down
              </Button>
            )}
          </div>

          <StatTiles
            tiles={
              active
                ? [
                    { icon: UserPlus, tint: "rose", label: "Joins in this raid", value: active.joins },
                    {
                      icon: ShieldX,
                      tint: "amber",
                      label: active.action === "watch" ? "Response" : ACTION_LABELS[active.action],
                      value: active.action === "watch" ? "Watch" : active.actioned,
                    },
                    { icon: Zap, tint: "violet", label: "Channels locked", value: active.lockedChannels },
                    { icon: SlidersHorizontal, tint: "blue", label: "Verification", value: active.verificationRaised ? "Raised" : "Same" },
                  ]
                : [
                    { icon: UserPlus, tint: "blue", label: "Joins, 10 min", value: antiRaid.joins10m },
                    { icon: Users, tint: "amber", label: "Young accounts", value: antiRaid.youngJoins10m },
                    { icon: ShieldX, tint: "rose", label: "Raids, 30 days", value: antiRaid.raids30d },
                    {
                      icon: MessageCircleWarning,
                      tint: antiRaid.alertChannel ? "green" : "neutral",
                      label: "Alerts",
                      value: antiRaid.alertChannel ? "On" : "Log only",
                    },
                  ]
            }
          />

          <Section icon={Clock} tint="blue" title="Joins per minute" hint="Last 10 minutes">
            <ChartContainer config={CHART} className="aspect-auto h-44 w-full">
              <BarChart data={minutes} margin={{ left: 0, right: 4, top: 8 }} barCategoryGap="28%">
                <CartesianGrid vertical={false} />
                <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} interval="preserveStartEnd" />
                <YAxis tickLine={false} axisLine={false} width={32} allowDecimals={false} />
                <ChartTooltip
                  cursor={{ fill: "var(--muted)", fillOpacity: 0.7, stroke: "none", strokeWidth: 0 }}
                  content={<ChartTooltipContent indicator="dot" />}
                />
                <Bar
                  dataKey="joins"
                  fill="var(--color-joins)"
                  radius={[3, 3, 0, 0]}
                  isAnimationActive={!reduced}
                  animationDuration={750}
                  animationEasing="ease-out"
                />
              </BarChart>
            </ChartContainer>
          </Section>
        </TabsContent>

        <TabsContent value="settings" className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
          <div className="flex flex-col gap-4">
            <SettingGroup title="Detection" icon={SlidersHorizontal} tint="blue">
              <SettingRow label="Protection" hint="Watch joins for bursts">
                <Switch checked={draft.enabled} onCheckedChange={(value) => set("enabled", value)} aria-label="Anti-Raid enabled" />
              </SettingRow>
              <SettingRow label="Join threshold" hint="Joins that make a raid">
                <Slider
                  min={LIMITS.joinThreshold.min}
                  max={LIMITS.joinThreshold.max}
                  step={1}
                  value={[draft.joinThreshold]}
                  onValueChange={([next]) => set("joinThreshold", next ?? draft.joinThreshold)}
                  aria-label="Join threshold"
                />
                <ValueText>{draft.joinThreshold} joins</ValueText>
              </SettingRow>
              <SettingRow label="Time window" hint="Span the joins are counted in">
                <Slider
                  min={LIMITS.windowSeconds.min}
                  max={LIMITS.windowSeconds.max}
                  step={1}
                  value={[draft.windowSeconds]}
                  onValueChange={([next]) => set("windowSeconds", next ?? draft.windowSeconds)}
                  aria-label="Time window"
                />
                <ValueText>{draft.windowSeconds} s</ValueText>
              </SettingRow>
              <SettingRow label="Young account age" hint="Younger accounts are flagged">
                <Slider
                  min={LIMITS.minAccountAgeDays.min}
                  max={LIMITS.minAccountAgeDays.max}
                  step={1}
                  value={[draft.minAccountAgeDays]}
                  onValueChange={([next]) => set("minAccountAgeDays", next ?? draft.minAccountAgeDays)}
                  aria-label="Young account age"
                />
                <ValueText>{draft.minAccountAgeDays} days</ValueText>
              </SettingRow>
            </SettingGroup>

            <SettingGroup title="Response" icon={ShieldX} tint="rose">
              <SettingRow label="Accounts that join" hint={ACTION_HINTS[draft.action]}>
                <ToggleGroup
                  type="single"
                  variant="outline"
                  value={draft.action}
                  aria-label="Response"
                  onValueChange={(value) => value && set("action", value as RaidAction)}
                >
                  {RAID_ACTIONS.map((action) => (
                    <ToggleGroupItem key={action} value={action} className="px-3">
                      {ACTION_LABELS[action]}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </SettingRow>
              <SettingRow label="Lock channels" hint="Nobody writes until it ends">
                <Switch checked={draft.lockChannels} onCheckedChange={(value) => set("lockChannels", value)} aria-label="Lock channels" />
              </SettingRow>
              <SettingRow label="Raise verification" hint="Stricter Discord level">
                <Switch
                  checked={draft.raiseVerification}
                  onCheckedChange={(value) => set("raiseVerification", value)}
                  aria-label="Raise verification"
                />
              </SettingRow>
            </SettingGroup>

            <SettingGroup title="Alerts" icon={MessageCircleWarning} tint="amber">
              <SettingRow label="Alert channel" htmlFor="alert-channel" hint="Where raids are reported">
                <Select value={channel} onValueChange={setChannel}>
                  <SelectTrigger id="alert-channel" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NO_CHANNEL}>None</SelectItem>
                    {antiRaid.channels.map((item) => (
                      <SelectItem key={item.id} value={item.id}>
                        #{item.name}
                        {item.category ? ` · ${item.category}` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </SettingRow>
              <SettingRow label="Alert administrators" hint="Mention them in alerts">
                <Switch
                  checked={draft.alertAdmins}
                  onCheckedChange={(value) => set("alertAdmins", value)}
                  aria-label="Alert administrators"
                />
              </SettingRow>
            </SettingGroup>
          </div>
          <aside className="flex flex-col gap-3 rounded-xl border bg-card p-4 lg:sticky lg:top-20">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <IconTile icon={ShieldX} tint="rose" size="sm" /> Your rule
            </div>
            <p className="text-sm leading-relaxed">{ruleSummary}</p>
            {needs.length > 0 ? (
              <div className="flex flex-col gap-1.5 border-t pt-3">
                <span className="text-xs text-muted-foreground">Bot needs</span>
                <div className="flex flex-wrap gap-1.5">
                  {needs.map((need) => (
                    <Pill key={need} tint="amber">
                      {need}
                    </Pill>
                  ))}
                </div>
              </div>
            ) : null}
          </aside>
        </TabsContent>

        <TabsContent value="history">
          <Section icon={History} tint="violet" title="Raid history" hint="Last 30 days" flush>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Started</TableHead>
                  <TableHead>Trigger</TableHead>
                  <TableHead>Joins</TableHead>
                  <TableHead>Response</TableHead>
                  <TableHead>Duration</TableHead>
                  <TableHead className="text-right">Ended by</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {antiRaid.history.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center text-muted-foreground">
                      No raid in the last 30 days.
                    </TableCell>
                  </TableRow>
                ) : (
                  antiRaid.history.map((raid: RaidRecord) => (
                    <TableRow key={raid.id}>
                      <TableCell>{timeAgo(new Date(raid.startedAt), new Date(now))}</TableCell>
                      <TableCell>
                        {raid.trigger === "manual" ? `Lockdown${raid.startedByName ? ` by ${raid.startedByName}` : ""}` : "Detected"}
                      </TableCell>
                      <TableCell className="tabular-nums">{raid.joins}</TableCell>
                      <TableCell>
                        {raid.action === "watch" ? "Watch only" : `${ACTION_LABELS[raid.action]} · ${raid.actioned}`}
                        {raid.failed > 0 ? <span className="text-danger"> · {raid.failed} failed</span> : null}
                      </TableCell>
                      <TableCell className="tabular-nums">{duration(raid.startedAt, raid.endedAt)}</TableCell>
                      <TableCell className="text-right text-muted-foreground">{raid.endedByName ?? "Ended by itself"}</TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </Section>
        </TabsContent>
      </Tabs>

      <SaveBar dirty={dirty} busy={saving} notice={notice} onSave={save} onCancel={cancel} />

      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Lock the server down?</DialogTitle>
            <DialogDescription>
              The bot starts a raid response now:{" "}
              {draft.action === "watch" ? "it only watches and reports" : ACTION_LABELS[draft.action].toLowerCase()} for new joins
              {draft.lockChannels ? ", locks the channels" : ""}
              {draft.raiseVerification ? " and raises verification" : ""}. You can end it at any time.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={() => request("start")}>
              Lock down
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
