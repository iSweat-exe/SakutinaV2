import type { Metadata } from "next";
import { Box } from "runeicons-react";
import { DayArea } from "@/components/dev/dev-charts";
import { DataUnavailable, DevPage, megabytes, utc } from "@/components/dev/dev-page";
import { Section } from "@/components/kit/section";
import { StatTiles } from "@/components/kit/stat-tiles";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Progress } from "@/components/ui/progress";
import { number } from "@/lib/format";
import { getDevDatabase } from "@/lib/panel-db/developer/developer";
import { projectSaturation } from "@/lib/panel-db/developer/telemetry-schema";

export const metadata: Metadata = { title: "Database · Developer" };

/** The free Supabase plan pauses a project after a week without activity. */
const PAUSE_AFTER_DAYS = 7;

async function DatabaseData() {
  const db = await getDevDatabase().catch(() => null);

  if (!db) {
    return <DataUnavailable />;
  }

  const now = new Date();
  const percent = Math.min(100, Math.round((1000 * db.dbBytes) / db.limitBytes) / 10);
  const projection = projectSaturation(db.history, db.limitBytes, now);
  const silentDays = db.lastHeartbeatAt ? (now.getTime() - new Date(db.lastHeartbeatAt).getTime()) / 86_400_000 : null;

  return (
    <div className="flex flex-col gap-4">
      {silentDays !== null && silentDays >= PAUSE_AFTER_DAYS - 2 ? (
        <Alert variant="destructive">
          <AlertTitle>The project may be paused soon</AlertTitle>
          <AlertDescription>
            Nothing has written to the database for {Math.floor(silentDays)} days (last heartbeat {utc(db.lastHeartbeatAt)}). The free plan
            pauses it after {PAUSE_AFTER_DAYS} days without activity.
          </AlertDescription>
        </Alert>
      ) : null}
      <StatTiles
        tiles={[
          {
            icon: Box,
            tint: percent >= 90 ? "rose" : percent >= 70 ? "amber" : "blue",
            label: "Used",
            value: megabytes(db.dbBytes),
            note: `${percent}% of ${megabytes(db.limitBytes)}`,
          },
          {
            icon: Box,
            tint: "violet",
            label: "Growth",
            value:
              projection.kind === "projected"
                ? `${megabytes(projection.bytesPerDay)} / day`
                : projection.kind === "stable"
                  ? "Stable"
                  : "—",
            note: projection.kind === "unknown" ? "Needs 3 days of history" : "Trend over the last 60 days",
          },
          {
            icon: Box,
            tint: projection.kind === "projected" && projection.daysLeft < 90 ? "rose" : "green",
            label: "Full around",
            value: projection.kind === "projected" ? projection.date : projection.kind === "stable" ? "Not at this pace" : "—",
            note: projection.kind === "projected" ? `in ${number(Math.round(projection.daysLeft))} days` : undefined,
          },
        ]}
      />
      <Progress value={percent} aria-label="Share of the database limit used" />
      <Section title="Size per day" hint="Whole database, one snapshot a day; the dashed line is the plan limit">
        <DayArea
          rows={db.history.map((point) => ({ day: point.day, mb: Math.round((point.bytes / 1_048_576) * 10) / 10 }))}
          series={[{ key: "mb", label: "Size", color: "var(--chart-1)" }]}
          limit={{ value: Math.round(db.limitBytes / 1_048_576), label: "Limit" }}
          unit=" MB"
        />
      </Section>
      <Section
        title="Largest tables"
        hint="Public schema, with indexes. Supabase counts every schema, so its own figure is a little higher."
        flush
      >
        <ul className="divide-y">
          {db.tables.map((table) => (
            <li key={table.name} className="flex items-center gap-3 px-4 py-2 text-sm">
              <span className="min-w-0 flex-1 truncate font-mono text-xs">{table.name}</span>
              <span className="text-xs text-muted-foreground tabular-nums">{number(table.rows)} rows</span>
              <span className="w-24 text-right tabular-nums">{megabytes(table.bytes)}</span>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}

export default function DatabasePage() {
  return (
    <DevPage title="Database">
      <DatabaseData />
    </DevPage>
  );
}
