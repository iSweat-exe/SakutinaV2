"use client";

import { formatUptime, number, timeAgo } from "@/lib/format";
import type { DevJob } from "@/lib/panel-db/developer/telemetry-schema";
import { Banner, DataTable, Section, Status, type Column } from "@/v2";

const every = (seconds: number) => (seconds < 120 ? `${seconds} s` : formatUptime(seconds));

/** The bot's scheduled jobs with their last pass; a job that missed three intervals raises a banner. */
export function JobsView({ jobs, now }: Readonly<{ jobs: ReadonlyArray<DevJob>; now: number }>) {
  const late = jobs.filter((job) => job.late);
  const columns: Column<DevJob>[] = [
    {
      key: "job",
      label: "Job",
      width: "minmax(0,1.6fr)",
      role: "title",
      cell: (job) => (
        <>
          <b className="dv-cap">{job.job}</b>
          {job.lastError && <small>{job.lastError}</small>}
        </>
      ),
    },
    {
      key: "last",
      label: "Last run",
      width: "170px",
      cell: (job) => (
        <>
          <span className="n">{job.lastFinishedAt ? timeAgo(new Date(job.lastFinishedAt), new Date(now)) : "never"}</span>
          <small>every {every(job.intervalSeconds)}</small>
        </>
      ),
    },
    {
      key: "perf",
      label: "Performance",
      width: "210px",
      cell: (job) => (
        <>
          <span className="n">{job.lastDurationMs === null ? "—" : `${number(job.lastDurationMs)} ms`}</span>
          <small>
            {number(job.runs)} runs · {number(job.failures)} failed
          </small>
        </>
      ),
    },
    {
      key: "status",
      label: "Status",
      width: "130px",
      role: "status",
      cell: (job) => (
        <Status tone={job.late ? "bad" : job.lastOk ? "ok" : "warn"}>
          {job.late ? "Late" : job.lastOk ? "Healthy" : "Last pass failed"}
        </Status>
      ),
    },
  ];

  return (
    <>
      {late.length > 0 && (
        <Banner tone="bad" title={late.length === 1 ? "A job has stopped running" : `${late.length} jobs have stopped running`}>
          {late.map((job) => job.job).join(", ")}: no pass for more than three times the usual interval.
        </Banner>
      )}
      <Section title="Jobs" caption="Last pass written by the bot, once a minute">
        <DataTable
          label="Background jobs"
          columns={columns}
          rows={jobs}
          rowKey={(job) => job.job}
          empty={{ icon: "clock", title: "No pass recorded yet", hint: "The bot writes them once a minute after it starts." }}
        />
      </Section>
    </>
  );
}
