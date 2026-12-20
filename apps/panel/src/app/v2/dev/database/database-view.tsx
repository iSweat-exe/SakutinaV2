"use client";

import { dayTitle, number } from "@/lib/format";
import { projectSaturation, type DevDatabase } from "@/lib/panel-db/developer/telemetry-schema";
import { AreaChart, Banner, DataTable, KpiStrip, Section, type Column } from "@/v2";
import { dayAxis, megabytes, utc } from "@/v2/dev-format";

/** The free Supabase plan pauses a project after a week without activity. */
const PAUSE_AFTER_DAYS = 7;

type Table = DevDatabase["tables"][number];

/** How much of the plan the database uses, how fast it grows, and which tables take the room. */
export function DatabaseView({ data: db, now }: Readonly<{ data: DevDatabase; now: number }>) {
  const clock = new Date(now);
  const axis = dayAxis(db.history.map((point) => point.day));
  const percent = Math.min(100, Math.round((1000 * db.dbBytes) / db.limitBytes) / 10);
  const projection = projectSaturation(db.history, db.limitBytes, clock);
  const silentDays = db.lastHeartbeatAt ? (now - new Date(db.lastHeartbeatAt).getTime()) / 86_400_000 : null;
  const biggest = Math.max(1, ...db.tables.map((table) => table.bytes));

  const columns: Column<Table>[] = [
    {
      key: "name",
      label: "Table",
      width: "minmax(0,1fr)",
      role: "title",
      cell: (table) => (
        <>
          <span className="mn">{table.name}</span>
          <span className="mini" style={{ ["--w" as string]: `${(table.bytes / biggest) * 100}%` }}>
            <i />
          </span>
        </>
      ),
    },
    { key: "rows", label: "Rows", width: "120px", numeric: true, cell: (table) => `${number(table.rows)} rows` },
    { key: "size", label: "Size", width: "90px", numeric: true, cell: (table) => megabytes(table.bytes) },
  ];

  return (
    <>
      {silentDays !== null && silentDays >= PAUSE_AFTER_DAYS - 2 && (
        <Banner tone="bad" title="The project may be paused soon">
          Nothing has written to the database for {Math.floor(silentDays)} days (last heartbeat {utc(db.lastHeartbeatAt)}). The free plan
          pauses it after {PAUSE_AFTER_DAYS} days without activity.
        </Banner>
      )}
      <KpiStrip
        items={[
          { label: "Used", value: megabytes(db.dbBytes), context: `${percent}% of ${megabytes(db.limitBytes)}` },
          {
            label: "Growth",
            value:
              projection.kind === "projected"
                ? `${megabytes(projection.bytesPerDay)} / day`
                : projection.kind === "stable"
                  ? "Stable"
                  : "—",
            context: projection.kind === "unknown" ? "Needs 3 days of history" : "Trend over the last 60 days",
          },
          {
            label: "Full around",
            value: projection.kind === "projected" ? projection.date : projection.kind === "stable" ? "Not at this pace" : "—",
            context: projection.kind === "projected" ? `In ${number(Math.round(projection.daysLeft))} days` : undefined,
          },
        ]}
      />
      <div>
        <div className="meter dv-plan" role="img" aria-label={`${megabytes(db.dbBytes)} used of ${megabytes(db.limitBytes)}`}>
          <i style={{ ["--p" as string]: `${percent}%` }} />
        </div>
        <div className="dv-plan-lab">
          <span>{megabytes(db.dbBytes)} used</span>
          <span>{megabytes(db.limitBytes)} plan limit</span>
        </div>
      </div>
      <Section title="Size per day" caption="Whole database, one snapshot a day. The dashed line is the plan limit.">
        <AreaChart
          title="Database size"
          caption="Database size in MB, one snapshot a day"
          height={200}
          limit={{ value: Math.round(db.limitBytes / 1_048_576), label: `Limit ${megabytes(db.limitBytes)}` }}
          data={db.history.map((point, i) => ({
            label: axis[i]!,
            value: Math.round((point.bytes / 1_048_576) * 10) / 10,
            tip: `${dayTitle(point.day)}: ${megabytes(point.bytes)}`,
          }))}
        />
      </Section>
      <Section
        title="Largest tables"
        caption="Public schema, with indexes. Supabase counts every schema, so its own figure is a little higher."
      >
        <DataTable label="Largest tables" columns={columns} rows={db.tables} rowKey={(table) => table.name} />
      </Section>
    </>
  );
}
