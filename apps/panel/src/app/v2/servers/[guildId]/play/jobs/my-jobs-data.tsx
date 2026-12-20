import { EmptyState, JobLevels, Meter, Section, Tag, Tile } from "@/v2";
import { GuildPage } from "@/v2/guild-page";
import { getMyJobs } from "@/lib/panel-db/jobs/jobs";

const when = (iso: string) => `${new Date(iso).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" })} UTC`;

/** The signed-in member's jobs, levels and progress (read-only; jobs are chosen in Discord with /me job). Reads cookies: render it inside <Suspense>. */
export function MyJobsData({ params }: Readonly<{ params: Promise<{ guildId: string }> }>) {
  return (
    <GuildPage
      params={params}
      scope="member"
      title="My jobs"
      load={getMyJobs}
      description={(serverName, jobs) => {
        if (!jobs.enabled) return `${serverName} · Jobs are closed`;
        const active = jobs.items.find((job) => job.id === jobs.active);
        return `${serverName} · ${active ? `Working as ${active.name}` : "No job yet, use /me job in Discord"}`;
      }}
    >
      {(jobs) =>
        !jobs.enabled ? (
          <EmptyState icon="briefcase" title="Jobs are closed" hint="An administrator can open them from Modules." />
        ) : (
          <Section
            title="Jobs"
            caption={
              jobs.canSwitchAt ? `You can switch jobs after ${when(jobs.canSwitchAt)}.` : "Choose or switch jobs in Discord with /me job."
            }
          >
            <div className="feed">
              {jobs.items.map((job) => {
                const target = job.levels.find((level) => level.level === job.level + 1)?.target ?? null;
                return (
                  <details key={job.id} className="row" style={{ display: "block" }}>
                    <summary style={{ display: "flex", alignItems: "center", gap: 14, cursor: "pointer", listStyle: "none" }}>
                      <Tile icon="briefcase" accent={job.id === jobs.active} />
                      <span className="grow">
                        <b>{job.name}</b>
                        <small>{job.description}</small>
                        {target !== null && (
                          <div style={{ marginTop: 8 }}>
                            <Meter value={job.progress} max={target} label={`Progress to level ${job.level + 1} of ${job.name}`} />
                          </div>
                        )}
                      </span>
                      {job.id === jobs.active && <Tag tone="ac">Current</Tag>}
                      <Tag tone={job.level >= 20 ? "warn" : undefined}>{job.level >= 20 ? "Master" : `Lv ${job.level}/20`}</Tag>
                    </summary>
                    <div style={{ marginTop: 14 }}>
                      <JobLevels job={job} current={job.level + 1} />
                    </div>
                  </details>
                );
              })}
            </div>
          </Section>
        )
      }
    </GuildPage>
  );
}
