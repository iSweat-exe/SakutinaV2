import { DataTable, type Column } from "./data-table";
import type { Job, JobLevel } from "@/lib/panel-db/jobs/jobs-schema";

const UNITS: Record<string, string> = {
  voice_minutes: "Minutes in voice",
  messages: "Messages",
  work: "Shifts",
  casino_plays: "Casino games",
  market_trades: "Stock trades",
};

const n = (value: number) => value.toLocaleString("en-GB");

/** The 20 challenges of a job: what each asks for and what it pays. `current` marks the level being worked on. */
export function JobLevels({ job, current }: Readonly<{ job: Job; current?: number }>) {
  const columns: ReadonlyArray<Column<JobLevel>> = [
    {
      key: "level",
      label: "Level",
      width: "80px",
      role: "title",
      cell: (row) => (row.level === current ? `${row.level} · now` : String(row.level)),
    },
    { key: "target", label: UNITS[job.metric] ?? job.metric, numeric: true, cell: (row) => n(row.target) },
    { key: "xp", label: "XP", numeric: true, width: "100px", cell: (row) => n(row.xp) },
    { key: "coins", label: "Coins", numeric: true, width: "100px", cell: (row) => n(row.coins) },
  ];

  return <DataTable columns={columns} rows={job.levels} rowKey={(row) => String(row.level)} label={`${job.name} levels`} />;
}
