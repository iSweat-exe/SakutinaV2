import { LevelTable } from "@/components/jobs/level-table";
import { Layers2, Star } from "runeicons-react";
import { Empty } from "@/components/kit/empty";
import { IconTile } from "@/components/kit/icon-tile";
import { Status } from "@/components/kit/status";
import { Progress } from "@/components/ui/progress";
import { number } from "@/lib/format";
import type { MyJobs } from "@/lib/panel-db/jobs/jobs-schema";

/** Member side (read-only): the job practised, the level and progress in each job, and when the member may switch. Jobs are chosen in Discord with /me job. */
export function MyJobsView({ jobs }: Readonly<{ jobs: MyJobs }>) {
  if (!jobs.enabled) {
    return <Empty icon={Layers2} tint="neutral" title="Jobs are closed" />;
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {jobs.active ? (
          <Status tint="teal" dot>
            {jobs.items.find((job) => job.id === jobs.active)?.name ?? jobs.active}
          </Status>
        ) : (
          <Status>No job · /me job in Discord</Status>
        )}
        {jobs.canSwitchAt ? (
          <span className="text-xs text-muted-foreground">
            Switch after {new Date(jobs.canSwitchAt).toLocaleString("en", { timeZone: "UTC" })} UTC
          </span>
        ) : null}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {jobs.items.map((job) => {
          const target = job.levels.find((level) => level.level === job.level + 1)?.target ?? null;

          return (
            <div
              key={job.id}
              className={`flex flex-col gap-3 rounded-xl border bg-card p-4 ${job.id === jobs.active ? "border-tint-teal/40" : ""}`}
            >
              <div className="flex items-center gap-3">
                <IconTile icon={job.level >= 20 ? Star : Layers2} tint={job.level >= 20 ? "amber" : "teal"} size="lg" />
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="flex items-center gap-2 font-semibold">
                    {job.name}
                    {job.id === jobs.active ? (
                      <Status tint="teal" dot>
                        Current
                      </Status>
                    ) : null}
                    {job.level >= 20 ? <Status tint="amber">Master</Status> : null}
                  </span>
                  <span className="text-xs text-muted-foreground">{job.description}</span>
                </div>
                <Status tint="violet">Lv {job.level}/20</Status>
              </div>
              {target !== null ? (
                <div className="flex items-center gap-2">
                  <Progress value={Math.min(100, (job.progress / target) * 100)} />
                  <span className="text-xs whitespace-nowrap tabular-nums text-muted-foreground">
                    {number(job.progress)}/{number(target)}
                  </span>
                </div>
              ) : null}
              <details>
                <summary className="cursor-pointer text-xs text-muted-foreground">All 20 levels</summary>
                <LevelTable job={job} current={job.level + 1} />
              </details>
            </div>
          );
        })}
      </div>
    </div>
  );
}
