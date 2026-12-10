"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { ShieldX, TriangleAlert, Zap } from "runeicons-react";
import { askRaid, chooseAlertChannel, saveAntiRaid, type ActionError } from "@/app/servers/[guildId]/manage/anti-raid/actions";
import { StatStrip } from "@/components/dashboard/stat-strip";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { timeAgo } from "@/lib/format";
import { LIMITS, RAID_ACTIONS, type AntiRaid, type AntiRaidSettings, type RaidAction, type RaidRecord } from "@/lib/panel-db/anti-raid/anti-raid-schema";
import { useReducedMotion } from "@/lib/use-reduced-motion";

const ACTION_LABELS: Record<RaidAction, string> = { watch: "Watch only", quarantine: "Quarantine", kick: "Kick", ban: "Ban" };

const ACTION_HINTS: Record<RaidAction, string> = {
  watch: "Observation mode: raids are detected, logged and reported, but nobody is touched and nothing is locked.",
  quarantine: "Accounts that join during a raid are timed out for 24 hours. Lift any of them from the Moderation page.",
  kick: "Accounts that join during a raid are removed from the server. They can join again with an invite.",
  ban: "Accounts that join during a raid are banned, and their messages of the last hour are deleted.",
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

const same = (a: AntiRaidSettings, b: AntiRaidSettings) => (Object.keys(a) as Array<keyof AntiRaidSettings>).every((key) => a[key] === b[key]);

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
  const set = <K extends keyof AntiRaidSettings>(key: K, value: AntiRaidSettings[K]) => setDraft((current) => ({ ...current, [key]: value }));

  function cancel() {
    setDraft(settings);
    setChannel(antiRaid.alertChannelId ?? NO_CHANNEL);
    setNotice(null);
  }

  function save() {
    setNotice(null);
    startSaving(async () => {
      const patch = Object.fromEntries((Object.keys(draft) as Array<keyof AntiRaidSettings>).filter((key) => draft[key] !== settings[key]).map((key) => [key, draft[key]]));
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
        setNotice({ tone: "error", text: result.error === "invalid" ? (action === "start" ? "A raid is already in progress." : "There is no raid to end.") : ERRORS[result.error] });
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
  const minutes = antiRaid.joinsPerMinute.map((joins, index) => ({ label: index === antiRaid.joinsPerMinute.length - 1 ? "now" : `−${antiRaid.joinsPerMinute.length - 1 - index} min`, joins }));
  const busy = saving || requesting;

  return (
    <>
      {antiRaid.lastFailure ? (
        <Alert variant="destructive">
          <TriangleAlert />
          <AlertTitle>The last {antiRaid.lastFailure.action === "start" ? "lockdown" : "end of raid"} request failed</AlertTitle>
          <AlertDescription>{antiRaid.lastFailure.error ?? "The bot could not run it."}</AlertDescription>
        </Alert>
      ) : null}

      <Card className={active ? "border-danger/50" : undefined}>
        <CardHeader className="flex flex-col items-start gap-4 sm:flex-row sm:justify-between">
          <div className="flex items-start gap-3">
            <span className={`flex size-9 shrink-0 items-center justify-center rounded-md ${active ? "bg-danger/15 text-danger" : "bg-muted text-muted-foreground"}`}>
              <ShieldX size={18} />
            </span>
            <div className="flex flex-col gap-1">
              <CardTitle>{active ? "Raid in progress" : settings.enabled ? "Protected" : "Protection off"}</CardTitle>
              <CardDescription>
                {active
                  ? `Started ${timeAgo(new Date(active.startedAt), new Date(now))} · ${active.trigger === "manual" ? `lockdown by ${active.startedByName ?? "an administrator"}` : "detected automatically"}.`
                  : settings.enabled
                    ? `${draft.joinThreshold} joins in ${draft.windowSeconds} s start a raid response.`
                    : "Joins are not watched. Turn it on below."}
              </CardDescription>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {pending ? <Badge variant="outline">{pending.action === "start" ? "Lockdown requested" : "Ending requested"}</Badge> : null}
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
        </CardHeader>
        {active ? (
          <CardContent className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
            {(
              [
                ["Joins", String(active.joins)],
                ["Response", active.action === "watch" ? "Watch only" : `${ACTION_LABELS[active.action]} · ${active.actioned}`],
                ["Channels locked", String(active.lockedChannels)],
                ["Verification", active.verificationRaised ? "Raised" : "Unchanged"],
              ] as const
            ).map(([label, value]) => (
              <div key={label} className="flex flex-col gap-0.5">
                <span className="text-muted-foreground">{label}</span>
                <span className="font-medium tabular-nums">{value}</span>
              </div>
            ))}
          </CardContent>
        ) : null}
      </Card>

      <StatStrip
        stats={[
          { label: "Joins, last 10 min", value: antiRaid.joins10m, note: `${draft.joinThreshold} in ${draft.windowSeconds} s triggers a raid` },
          { label: "Young accounts", value: antiRaid.youngJoins10m, note: draft.minAccountAgeDays > 0 ? `Under ${draft.minAccountAgeDays} days old` : "Age check is off" },
          { label: "Raids, 30 days", value: antiRaid.raids30d, note: "Detected or started by hand" },
          { label: "Alerts", value: antiRaid.alertChannel ? 1 : 0, note: antiRaid.alertChannel ? "Sent to a channel" : "Only logged" },
        ]}
      />

      <Card>
        <CardHeader>
          <CardTitle>Joins per minute</CardTitle>
          <CardDescription>The last 10 minutes, the right-most bar is the current minute.</CardDescription>
        </CardHeader>
        <CardContent>
          <ChartContainer config={CHART} className="aspect-auto h-44 w-full">
            <BarChart data={minutes} margin={{ left: 0, right: 4, top: 8 }} barCategoryGap="28%">
              <CartesianGrid vertical={false} />
              <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} interval="preserveStartEnd" />
              <YAxis tickLine={false} axisLine={false} width={32} allowDecimals={false} />
              <ChartTooltip cursor={{ fill: "var(--muted)", fillOpacity: 0.7, stroke: "none", strokeWidth: 0 }} content={<ChartTooltipContent indicator="dot" />} />
              <Bar dataKey="joins" fill="var(--color-joins)" radius={[2, 2, 0, 0]} isAnimationActive={!reduced} animationDuration={750} animationEasing="ease-out" />
            </BarChart>
          </ChartContainer>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-start justify-between gap-4">
            <div className="flex flex-col gap-1.5">
              <CardTitle>Detection</CardTitle>
              <CardDescription>When a burst of joins counts as a raid.</CardDescription>
            </div>
            <Switch checked={draft.enabled} onCheckedChange={(value) => set("enabled", value)} aria-label="Anti-Raid enabled" />
          </CardHeader>
          <CardContent className="flex flex-col gap-6">
            <SliderRow label="Join threshold" value={draft.joinThreshold} unit="joins" limits={LIMITS.joinThreshold} onChange={(value) => set("joinThreshold", value)} />
            <SliderRow label="Time window" value={draft.windowSeconds} unit="s" limits={LIMITS.windowSeconds} onChange={(value) => set("windowSeconds", value)} />
            <SliderRow label="Young account age" value={draft.minAccountAgeDays} unit="days" limits={LIMITS.minAccountAgeDays} onChange={(value) => set("minAccountAgeDays", value)} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Response</CardTitle>
            <CardDescription>What the bot does to accounts that join during a raid.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-5">
            <div className="flex flex-col gap-2">
              <ToggleGroup type="single" variant="outline" value={draft.action} aria-label="Response" onValueChange={(value) => value && set("action", value as RaidAction)}>
                {RAID_ACTIONS.map((action) => (
                  <ToggleGroupItem key={action} value={action} className="px-3">
                    {ACTION_LABELS[action]}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
              <p className="text-sm text-muted-foreground">{ACTION_HINTS[draft.action]}</p>
            </div>
            <ToggleRow label="Lock channels" hint="Members cannot write until the raid ends." checked={draft.lockChannels} onChange={(value) => set("lockChannels", value)} />
            <ToggleRow label="Alert administrators" hint="Mention them in the alert channel." checked={draft.alertAdmins} onChange={(value) => set("alertAdmins", value)} />
            <ToggleRow label="Raise verification" hint="Require a stricter Discord verification level." checked={draft.raiseVerification} onChange={(value) => set("raiseVerification", value)} />
            <div className="flex flex-col gap-2">
              <Label htmlFor="alert-channel">Alert channel</Label>
              <Select value={channel} onValueChange={setChannel}>
                <SelectTrigger id="alert-channel" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_CHANNEL}>None (alerts are only logged)</SelectItem>
                  {antiRaid.channels.map((item) => (
                    <SelectItem key={item.id} value={item.id}>
                      #{item.name}
                      {item.category ? ` · ${item.category}` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {needs.length > 0 ? <p className="text-sm text-muted-foreground">The bot needs: {needs.join(", ")}.</p> : null}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Raid history</CardTitle>
          <CardDescription>The last 30 days.</CardDescription>
        </CardHeader>
        <CardContent>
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
                    <TableCell>{raid.trigger === "manual" ? `Lockdown${raid.startedByName ? ` by ${raid.startedByName}` : ""}` : "Detected"}</TableCell>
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
        </CardContent>
      </Card>

      <div className="sticky bottom-4 z-10 flex items-center justify-between gap-3 rounded-lg border bg-card px-4 py-3 data-[idle=true]:hidden" data-idle={!dirty && !notice}>
        <p className={`text-sm ${notice?.tone === "error" ? "text-danger" : "text-muted-foreground"}`} role="status">
          {notice ? notice.text : "You have unsaved changes."}
        </p>
        <div className="flex gap-2">
          <Button variant="outline" disabled={!dirty || busy} onClick={cancel}>
            Cancel
          </Button>
          <Button disabled={!dirty || busy} onClick={save}>
            {saving ? "Saving…" : "Save changes"}
          </Button>
        </div>
      </div>

      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Lock the server down?</DialogTitle>
            <DialogDescription>
              The bot starts a raid response now: {draft.action === "watch" ? "it only watches and reports" : ACTION_LABELS[draft.action].toLowerCase()} for new joins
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

function SliderRow({ label, value, unit, limits, onChange }: Readonly<{ label: string; value: number; unit: string; limits: Readonly<{ min: number; max: number }>; onChange: (value: number) => void }>) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between text-sm">
        <Label>{label}</Label>
        <span className="font-medium tabular-nums">
          {value} {unit}
        </span>
      </div>
      <Slider min={limits.min} max={limits.max} step={1} value={[value]} onValueChange={([next]) => onChange(next ?? value)} aria-label={label} />
    </div>
  );
}

function ToggleRow({ label, hint, checked, onChange }: Readonly<{ label: string; hint: string; checked: boolean; onChange: (value: boolean) => void }>) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="flex flex-col gap-0.5">
        <span className="text-sm font-medium">{label}</span>
        <span className="text-sm text-muted-foreground">{hint}</span>
      </div>
      <Switch checked={checked} onCheckedChange={onChange} aria-label={label} />
    </div>
  );
}
