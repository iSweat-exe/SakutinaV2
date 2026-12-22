"use client";

import { useMemo, useState } from "react";
import { saveJobSettings } from "@/app/servers/[guildId]/jobs/actions";
import { JOB_SWITCH_HOURS, type ProgressFeatures } from "@/lib/panel-db/achievements/achievements-schema";
import type { JobStats } from "@/lib/panel-db/jobs/jobs-schema";
import { EmptyState, Input, KpiStrip, PageHeader, SaveStatus, Section, Switch, Tile, useAutoSave } from "@/v2";
import { JobLevels } from "@/v2/job-levels";
import type { IconName } from "@/v2";

const ICONS: Readonly<Record<string, IconName>> = {
  speaker: "mic",
  chronicler: "message",
  labourer: "briefcase",
  gambler: "dice",
  trader: "chart",
};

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

  const workers = jobs.reduce((sum, item) => sum + item.active, 0);
  const masters = jobs.reduce((sum, item) => sum + item.masters, 0);
  const average =
    workers === 0 ? 0 : Math.round((jobs.reduce((sum, item) => sum + item.averageLevel * item.active, 0) / workers) * 10) / 10;
  const n = (value: number) => value.toLocaleString("en-GB");

  const rules = (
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
        <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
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
        </span>
      </div>
    </div>
  );

  return (
    <>
      <PageHeader title="Jobs" description={`${serverName} · Work that pays members in server coins`}>
        <SaveStatus state={state} />
      </PageHeader>
      <KpiStrip
        items={[
          { label: "Jobs", value: n(jobs.length), context: enabled ? "Open to members" : "Closed" },
          { label: "Workers", value: n(workers), context: "members with a job" },
          { label: "At level 20", value: n(masters), context: "masters" },
          { label: "Average level", value: String(average), context: "of those working" },
        ]}
      />
      <div className="cols2">
        <section className="col colA" aria-label="Jobs">
          <Section title="Jobs" caption="Pick one to see its 20 challenges.">
            {jobs.length === 0 ? (
              <EmptyState icon="briefcase" title="No jobs yet" hint="The bot publishes them at startup." />
            ) : (
              <div className="feed">
                {jobs.map((item) => (
                  <button
                    type="button"
                    className="row sel-row"
                    key={item.id}
                    aria-pressed={item.id === job?.id}
                    onClick={() => setJobId(item.id)}
                  >
                    <Tile icon={ICONS[item.id] ?? "briefcase"} accent />
                    <span className="grow">
                      <b>{item.name}</b>
                      <small>{item.description}</small>
                    </span>
                    <span className="wk">
                      {n(item.active)}
                      <small>workers</small>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </Section>
        </section>
        <section className="col colB" aria-label="Job rules">
          <Section title="Rules" caption={enabled ? "Jobs are open." : "Jobs are closed."}>
            {rules}
          </Section>
        </section>
      </div>
      {job && (
        <Section title={`${job.name} levels`} caption="Members earn XP and coins at every level.">
          <JobLevels job={job} />
        </Section>
      )}
    </>
  );
}
