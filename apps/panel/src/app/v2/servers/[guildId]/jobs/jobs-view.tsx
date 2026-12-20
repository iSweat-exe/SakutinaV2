"use client";

import { useMemo, useState } from "react";
import { saveJobSettings } from "@/app/servers/[guildId]/jobs/actions";
import { JOB_SWITCH_HOURS, type ProgressFeatures } from "@/lib/panel-db/achievements/achievements-schema";
import type { JobStats } from "@/lib/panel-db/jobs/jobs-schema";
import { Dropdown, EmptyState, Input, KpiStrip, PageHeader, SaveStatus, Section, Switch, useAutoSave } from "@/v2";
import { JobLevels } from "@/v2/job-levels";

/** Settings autosave (no Save button); the levels of each job are read-only. */
export function JobsView({
  guildId,
  serverName,
  features,
  jobs,
}: Readonly<{ guildId: string; serverName: string; features: ProgressFeatures; jobs: readonly JobStats[] }>) {
  const [enabled, setEnabled] = useState(features.jobsEnabled);
  const [hours, setHours] = useState(features.jobSwitchHours);
  const [jobId, setJobId] = useState(jobs[0]?.id ?? null);
  const draft = useMemo(() => ({ enabled, hours }), [enabled, hours]);
  const job = jobs.find((item) => item.id === jobId) ?? jobs[0];

  const state = useAutoSave(
    draft,
    async (value) => {
      const result = await saveJobSettings(guildId, { jobsEnabled: value.enabled, jobSwitchHours: value.hours });
      if (!result.ok) throw new Error(result.message);
    },
    { label: "job settings" },
  );

  return (
    <>
      <PageHeader title="Jobs" description={`${serverName} · Work that pays members in server coins`}>
        <SaveStatus state={state} />
      </PageHeader>
      <Section title="Rules" caption={enabled ? "Jobs are open." : "Jobs are closed."}>
        <div>
          <div className="set">
            <span className="grow">
              <b>Open jobs</b>
              <small>Members can pick a job with /me job.</small>
            </span>
            <Switch checked={enabled} label="Open jobs" onChange={setEnabled} />
          </div>
          <div className="set">
            <span className="grow">
              <b>Wait between two changes</b>
              <small>
                {JOB_SWITCH_HOURS.min} to {JOB_SWITCH_HOURS.max} hours; the first pick is free.
              </small>
            </span>
            <Input
              type="number"
              inputMode="numeric"
              aria-label="Hours to wait between two job changes"
              min={JOB_SWITCH_HOURS.min}
              max={JOB_SWITCH_HOURS.max}
              value={hours}
              onChange={(event) => {
                const next = Math.trunc(event.target.valueAsNumber);
                setHours(Number.isFinite(next) ? Math.min(JOB_SWITCH_HOURS.max, Math.max(JOB_SWITCH_HOURS.min, next)) : 0);
              }}
            />
            <span className="when">hours</span>
          </div>
        </div>
      </Section>
      {job ? (
        <Section
          title="Jobs"
          caption="Each job has 20 challenges; members earn XP and coins at every level."
          aside={
            <Dropdown
              label="Job"
              small
              options={jobs.map((item) => ({ value: item.id, label: item.name }))}
              value={job.id}
              onChange={setJobId}
            />
          }
        >
          <KpiStrip
            items={[
              { label: "Practising", value: job.active.toLocaleString("en-GB"), context: job.description },
              { label: "At level 20", value: job.masters.toLocaleString("en-GB"), context: "members" },
              { label: "Average level", value: String(job.averageLevel), context: "of those practising" },
            ]}
          />
          <JobLevels job={job} />
        </Section>
      ) : (
        <EmptyState icon="briefcase" title="No jobs yet" hint="The bot publishes them at startup." />
      )}
    </>
  );
}
