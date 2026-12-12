import type { Metadata } from "next";
import { Activity } from "runeicons-react";
import { DayArea } from "@/components/dev/dev-charts";
import { DataUnavailable, DevPage, utc } from "@/components/dev/dev-page";
import { Empty } from "@/components/kit/empty";
import { Section } from "@/components/kit/section";
import { StatTiles } from "@/components/kit/stat-tiles";
import { formatUptime } from "@/lib/format";
import { getDevUptime } from "@/lib/panel-db/developer/developer";

export const metadata: Metadata = { title: "Availability · Developer" };

async function UptimeData() {
  const uptime = await getDevUptime().catch(() => null);

  if (!uptime) {
    return <DataUnavailable />;
  }

  return (
    <div className="flex flex-col gap-4">
      <StatTiles
        tiles={[
          {
            icon: Activity,
            tint: uptime.downNow ? "rose" : "green",
            label: "Now",
            value: uptime.downNow ? "No heartbeat" : "Alive",
            note: `Last: ${utc(uptime.lastHeartbeatAt)}`,
          },
          {
            icon: Activity,
            tint: "blue",
            label: "Last 30 days",
            value: uptime.uptime30d === null ? "—" : `${uptime.uptime30d}%`,
            note: uptime.firstHeartbeatAt ? `Measured since ${utc(uptime.firstHeartbeatAt)}` : undefined,
          },
        ]}
      />
      <Section
        title="Availability per day"
        hint="Heartbeats received out of those expected (one a minute). A free Render service falls asleep after 15 minutes without a request."
      >
        {uptime.firstHeartbeatAt === null ? (
          <Empty icon={Activity} title="No heartbeat yet" hint="The bot writes one a minute once it runs this version." />
        ) : (
          <DayArea
            rows={uptime.days.map((day) => ({ day: day.day, uptime: day.uptime }))}
            series={[{ key: "uptime", label: "Availability", color: "var(--chart-2)" }]}
            domain={[0, 100]}
            unit="%"
          />
        )}
      </Section>
      <Section title="Interruptions" hint="Gaps of more than 3 minutes between two heartbeats, last 30 days" flush>
        {uptime.gaps.length === 0 ? (
          <Empty icon={Activity} tint="green" title="No interruption" />
        ) : (
          <ul className="divide-y">
            {uptime.gaps.map((gap) => (
              <li key={gap.from} className="flex items-center gap-3 px-4 py-2 text-xs">
                <span className="flex-1 tabular-nums">
                  {utc(gap.from)} → {utc(gap.to)}
                </span>
                <span className="font-medium tabular-nums">{formatUptime(gap.minutes * 60)}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}

export default function UptimePage() {
  return (
    <DevPage title="Availability">
      <UptimeData />
    </DevPage>
  );
}
