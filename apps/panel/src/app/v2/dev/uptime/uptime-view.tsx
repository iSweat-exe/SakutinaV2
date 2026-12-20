import { dayTitle, formatUptime } from "@/lib/format";
import type { DevUptime } from "@/lib/panel-db/developer/telemetry-schema";
import { BarChart, EmptyState, KpiStrip, Section } from "@/v2";
import { dayAxis, utc } from "@/v2/dev-format";

/** Heartbeat availability: now, the last 30 days per day, and the gaps longer than three minutes. */
export function UptimeView({ uptime }: Readonly<{ uptime: DevUptime }>) {
  const axis = dayAxis(uptime.days.map((d) => d.day));

  return (
    <>
      <KpiStrip
        items={[
          {
            label: "Now",
            value: <span className={uptime.downNow ? "dv-bad" : "dv-ok"}>{uptime.downNow ? "No heartbeat" : "Alive"}</span>,
            context: `Last heartbeat ${utc(uptime.lastHeartbeatAt)}`,
          },
          {
            label: "Last 30 days",
            value: uptime.uptime30d === null ? "—" : `${uptime.uptime30d}%`,
            context: uptime.firstHeartbeatAt ? `Measured since ${utc(uptime.firstHeartbeatAt)}` : undefined,
          },
        ]}
      />
      <Section
        title="Availability per day"
        caption="Heartbeats received out of those expected (one a minute). A free Render service falls asleep after 15 minutes without a request."
      >
        {uptime.firstHeartbeatAt === null ? (
          <EmptyState icon="pulse" title="No heartbeat yet" hint="The bot writes one a minute once it runs this version." />
        ) : (
          <BarChart
            title="Availability per day"
            caption="Availability in percent, last 30 days, UTC"
            height={220}
            data={uptime.days.map((d, i) => ({
              label: axis[i]!,
              value: d.uptime,
              tip: `${dayTitle(d.day)}: ${d.uptime === null ? "no data" : `${d.uptime}%`}`,
              flag: d.uptime !== null && d.uptime < 99,
            }))}
          />
        )}
      </Section>
      <Section title="Interruptions" caption="Gaps of more than 3 minutes between two heartbeats, last 30 days">
        {uptime.gaps.length === 0 ? (
          <EmptyState icon="check" title="No interruption" />
        ) : (
          <div className="dv-list">
            {uptime.gaps.map((gap) => (
              <div className="dv-gap" key={gap.from}>
                <span className="mn">
                  {utc(gap.from)} → {utc(gap.to)}
                </span>
                <b>{formatUptime(gap.minutes * 60)}</b>
              </div>
            ))}
          </div>
        )}
      </Section>
    </>
  );
}
