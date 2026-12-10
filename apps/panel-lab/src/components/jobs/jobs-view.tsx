"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { saveJobSettings } from "@/app/servers/[guildId]/jobs/actions";
import { LevelTable } from "@/components/jobs/level-table";
import { SaveBar } from "@/components/settings/save-bar";
import { SettingGroup, SettingRow } from "@/components/settings/setting-row";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { number } from "@/lib/format";
import { JOB_SWITCH_HOURS, type ProgressFeatures } from "@/lib/panel-db/achievements/achievements-schema";
import type { JobStats } from "@/lib/panel-db/jobs/jobs-schema";

/** Management side: switch jobs on, set the wait between two job changes, and browse each job's 20 levels with how many members practise it. */
export function JobsView({ guildId, features, jobs }: Readonly<{ guildId: string; features: ProgressFeatures; jobs: readonly JobStats[] }>) {
  const router = useRouter();
  const [saving, startSaving] = useTransition();
  const saved = { enabled: features.jobsEnabled, hours: features.jobSwitchHours };
  const [draft, setDraft] = useState(saved);
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const dirty = draft.enabled !== saved.enabled || draft.hours !== saved.hours;

  function save() {
    setNotice(null);
    startSaving(async () => {
      const result = await saveJobSettings(guildId, { jobsEnabled: draft.enabled, jobSwitchHours: draft.hours });
      setNotice(result.ok ? { tone: "ok", text: "Saved." } : { tone: "error", text: result.message });
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            Jobs
            <Badge variant={saved.enabled ? "default" : "secondary"}>{saved.enabled ? "On" : "Off"}</Badge>
          </CardTitle>
          <CardDescription>
            A member practises one job at a time. Each job has 20 levels; each level is a long challenge (hours or days of play) that pays XP and coins from the reserve, within the daily reward budget. A job&apos;s level has nothing to do with server XP, and progress in each job is kept when a member switches.
          </CardDescription>
        </CardHeader>
      </Card>

      <SettingGroup title="Settings">
        <SettingRow label="Open jobs" hint="Off by default." htmlFor="jobs-enabled">
          <Switch id="jobs-enabled" checked={draft.enabled} onCheckedChange={(enabled) => setDraft((value) => ({ ...value, enabled }))} />
        </SettingRow>
        <SettingRow label="Wait between two changes" hint={`Hours before a member may pick another job (${JOB_SWITCH_HOURS.min}–${JOB_SWITCH_HOURS.max}). The first choice is free.`} htmlFor="jobs-hours">
          <Input
            id="jobs-hours"
            type="number"
            inputMode="numeric"
            className="w-28 text-right tabular-nums"
            min={JOB_SWITCH_HOURS.min}
            max={JOB_SWITCH_HOURS.max}
            value={draft.hours}
            onChange={(event) => setDraft((value) => ({ ...value, hours: Number.isFinite(event.target.valueAsNumber) ? Math.trunc(event.target.valueAsNumber) : 0 }))}
          />
          <span className="w-16 text-sm text-muted-foreground">hours</span>
        </SettingRow>
      </SettingGroup>

      {jobs.length === 0 ? (
        <p className="text-sm text-muted-foreground">No jobs yet. The bot publishes its catalogue when it starts.</p>
      ) : (
        <Tabs defaultValue={jobs[0]!.id} className="flex flex-col gap-3">
          <TabsList className="flex-wrap">
            {jobs.map((job) => (
              <TabsTrigger key={job.id} value={job.id}>
                {job.name}
              </TabsTrigger>
            ))}
          </TabsList>
          {jobs.map((job) => (
            <TabsContent key={job.id} value={job.id}>
              <Card className="gap-0 py-0">
                <CardHeader className="border-b py-4">
                  <CardTitle>{job.name}</CardTitle>
                  <CardDescription>
                    {job.description} {number(job.active)} practising · {number(job.masters)} at level 20 · average level {job.averageLevel}
                  </CardDescription>
                </CardHeader>
                <CardContent className="px-0">
                  <LevelTable job={job} />
                </CardContent>
              </Card>
            </TabsContent>
          ))}
        </Tabs>
      )}

      <SaveBar dirty={dirty} busy={saving} notice={notice} canSave onSave={save} onCancel={() => { setDraft(saved); setNotice(null); }} />
    </div>
  );
}
