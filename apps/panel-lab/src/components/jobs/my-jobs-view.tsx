import { LevelTable } from "@/components/jobs/level-table";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { number } from "@/lib/format";
import type { MyJobs } from "@/lib/panel-db/jobs/jobs-schema";

/** Member side (read-only): the job practised, the level and progress in each job, and when the member may switch. Jobs are chosen in Discord with /me job. */
export function MyJobsView({ jobs }: Readonly<{ jobs: MyJobs }>) {
  if (!jobs.enabled) {
    return <p className="text-sm text-muted-foreground">Jobs are not open on this server.</p>;
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        {jobs.active ? `You practise ${jobs.items.find((job) => job.id === jobs.active)?.name ?? jobs.active}.` : "You do not practise any job yet: pick one in Discord with /me job."}
        {jobs.canSwitchAt ? ` You can switch after ${new Date(jobs.canSwitchAt).toLocaleString("en")}.` : ""}
      </p>
      <div className="grid gap-4 lg:grid-cols-2">
        {jobs.items.map((job) => {
          const target = job.levels.find((level) => level.level === job.level + 1)?.target ?? null;

          return (
            <Card key={job.id} className="gap-0 py-0">
              <CardHeader className="border-b py-4">
                <CardTitle className="flex items-center gap-2">
                  {job.name}
                  {job.id === jobs.active ? <Badge>Current</Badge> : null}
                  {job.level >= 20 ? <Badge variant="secondary">Master</Badge> : null}
                </CardTitle>
                <CardDescription>
                  {job.description} Level {job.level} / 20
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3 py-4">
                {target !== null ? (
                  <div className="flex flex-col gap-1">
                    <Progress value={Math.min(100, (job.progress / target) * 100)} />
                    <span className="text-xs tabular-nums text-muted-foreground">
                      {number(job.progress)} / {number(target)} for level {job.level + 1}
                    </span>
                  </div>
                ) : null}
                <details>
                  <summary className="cursor-pointer text-sm text-muted-foreground">All 20 levels</summary>
                  <LevelTable job={job} current={job.level + 1} />
                </details>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
