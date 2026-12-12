import type { Metadata } from "next";
import { Clock } from "runeicons-react";
import { DataUnavailable, DevPage } from "@/components/dev/dev-page";
import { Empty } from "@/components/kit/empty";
import { Section } from "@/components/kit/section";
import { Status } from "@/components/kit/status";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { formatUptime, number, timeAgo } from "@/lib/format";
import { getDevJobs } from "@/lib/panel-db/developer/developer";

export const metadata: Metadata = { title: "Background jobs · Developer" };

const every = (seconds: number) => (seconds < 120 ? `${seconds} s` : formatUptime(seconds));

async function JobsData() {
  const jobs = await getDevJobs().catch(() => null);

  if (!jobs) {
    return <DataUnavailable />;
  }

  const now = new Date();
  const late = jobs.filter((job) => job.late);

  return (
    <div className="flex flex-col gap-4">
      {late.length > 0 ? (
        <Alert variant="destructive">
          <AlertTitle>{late.length === 1 ? "A job has stopped running" : `${late.length} jobs have stopped running`}</AlertTitle>
          <AlertDescription>
            {late.map((job) => job.job).join(" · ")} — no pass for more than three times the usual interval.
          </AlertDescription>
        </Alert>
      ) : null}
      <Section title="Jobs" hint="Last pass written by the bot, once a minute" flush>
        {jobs.length === 0 ? (
          <Empty icon={Clock} title="No pass recorded yet" hint="The bot writes them once a minute after it starts." />
        ) : (
          <ul className="divide-y">
            {jobs.map((job) => {
              const finished = job.lastFinishedAt ? new Date(job.lastFinishedAt) : null;

              return (
                <li key={job.job} className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 px-4 py-3 text-sm sm:grid-cols-[1fr_8rem_8rem_auto]">
                  <span className="min-w-0">
                    <span className="block truncate font-medium capitalize">{job.job}</span>
                    {job.lastError ? <span className="block break-words text-xs text-muted-foreground">{job.lastError}</span> : null}
                  </span>
                  <span className="text-right text-xs text-muted-foreground tabular-nums sm:text-left">
                    {finished ? timeAgo(finished, now) : "never"}
                    <br />
                    every {every(job.intervalSeconds)}
                  </span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {job.lastDurationMs === null ? "—" : `${number(job.lastDurationMs)} ms`}
                    <br />
                    {number(job.runs)} runs · {number(job.failures)} failed
                  </span>
                  <span className="justify-self-end">
                    <Status tint={job.late ? "rose" : job.lastOk ? "green" : "amber"} dot>
                      {job.late ? "Late" : job.lastOk ? "Healthy" : "Last pass failed"}
                    </Status>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </Section>
    </div>
  );
}

export default function JobsPage() {
  return (
    <DevPage title="Background jobs">
      <JobsData />
    </DevPage>
  );
}
