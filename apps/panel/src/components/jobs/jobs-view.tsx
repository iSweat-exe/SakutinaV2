"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { saveJobSettings } from "@/app/servers/[guildId]/jobs/actions";
import { Layers2, Star, Users, Clock } from "runeicons-react";
import { Empty } from "@/components/kit/empty";

import { Section } from "@/components/kit/section";
import { StatTiles } from "@/components/kit/stat-tiles";
import { LevelTable } from "@/components/jobs/level-table";
import { SaveBar } from "@/components/settings/save-bar";
import { SettingGroup, SettingRow } from "@/components/settings/setting-row";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { number } from "@/lib/format";
import { JOB_SWITCH_HOURS, type ProgressFeatures } from "@/lib/panel-db/achievements/achievements-schema";
import type { JobStats } from "@/lib/panel-db/jobs/jobs-schema";

/** Management side: switch jobs on, set the wait between two job changes, and browse each job's 20 levels with how many members practise it. */
export function JobsView({
  guildId,
  features,
  jobs,
}: Readonly<{ guildId: string; features: ProgressFeatures; jobs: readonly JobStats[] }>) {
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
      <SettingGroup title="Settings" icon={Clock} tint="teal" description={saved.enabled ? "Jobs are open" : "Jobs are closed"}>
        <SettingRow label="Open jobs" hint="Members can pick a job" htmlFor="jobs-enabled">
          <Switch id="jobs-enabled" checked={draft.enabled} onCheckedChange={(enabled) => setDraft((value) => ({ ...value, enabled }))} />
        </SettingRow>
        <SettingRow
          label="Wait between two changes"
          hint={`${JOB_SWITCH_HOURS.min}–${JOB_SWITCH_HOURS.max} h, first pick is free`}
          htmlFor="jobs-hours"
        >
          <Input
            id="jobs-hours"
            type="number"
            inputMode="numeric"
            className="w-28 text-right tabular-nums"
            min={JOB_SWITCH_HOURS.min}
            max={JOB_SWITCH_HOURS.max}
            value={draft.hours}
            onChange={(event) =>
              setDraft((value) => ({
                ...value,
                hours: Number.isFinite(event.target.valueAsNumber) ? Math.trunc(event.target.valueAsNumber) : 0,
              }))
            }
          />
          <span className="w-16 text-sm text-muted-foreground">hours</span>
        </SettingRow>
      </SettingGroup>

      {jobs.length === 0 ? (
        <Empty icon={Layers2} tint="teal" title="No jobs yet" hint="The bot publishes them at startup." />
      ) : (
        <Tabs defaultValue={jobs[0]!.id} className="flex flex-col gap-3">
          <TabsList className="flex-wrap">
            {jobs.map((job) => (
              <TabsTrigger key={job.id} value={job.id}>
                <Layers2 size={14} /> {job.name}
              </TabsTrigger>
            ))}
          </TabsList>
          {jobs.map((job) => (
            <TabsContent key={job.id} value={job.id}>
              <div className="flex flex-col gap-3">
                <StatTiles
                  tiles={[
                    { icon: Users, tint: "teal", label: "Practising", value: number(job.active), note: job.description },
                    { icon: Star, tint: "amber", label: "At level 20", value: number(job.masters) },
                    { icon: Layers2, tint: "violet", label: "Average level", value: job.averageLevel },
                  ]}
                />
                <Section icon={Layers2} tint="teal" title={`${job.name} levels`} flush>
                  <LevelTable job={job} />
                </Section>
              </div>
            </TabsContent>
          ))}
        </Tabs>
      )}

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
