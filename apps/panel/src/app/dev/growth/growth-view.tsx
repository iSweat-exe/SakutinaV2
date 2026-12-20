import { dayTitle, number, signed } from "@/lib/format";
import type { DevGrowth } from "@/lib/panel-db/developer/telemetry-schema";
import { dayAxis } from "@/v2/dev-format";
import { AreaChart, EmptyState, KpiStrip, Section } from "@/v2";

/** Servers, people and members over time, from the bot's daily snapshot. */
export function GrowthView({ data: days }: Readonly<{ data: DevGrowth }>) {
  if (days.length === 0) {
    return <EmptyState icon="chart" title="No snapshot yet" hint="The bot writes one a day, the first about a minute after it starts." />;
  }

  const axis = dayAxis(days.map((d) => d.day));
  const first = days[0]!;
  const last = days.at(-1)!;
  const delta = (now: number, then: number) => signed(now - then);

  return (
    <>
      <KpiStrip
        items={[
          { label: "Servers", value: number(last.guilds), context: `${delta(last.guilds, first.guilds)} since ${first.day}` },
          {
            label: "Unique users",
            value: number(last.uniqueUsers),
            context: `${delta(last.uniqueUsers, first.uniqueUsers)} since ${first.day}`,
          },
          { label: "Members", value: number(last.members), context: "Counted per server" },
        ]}
      />
      <Section title="Servers" caption="One snapshot a day, because the database keeps no history of it">
        <AreaChart
          title="Servers"
          caption="Servers the bot is in, one snapshot a day"
          height={200}
          data={days.map((d, i) => ({ label: axis[i]!, value: d.guilds, tip: `${dayTitle(d.day)}: ${number(d.guilds)} servers` }))}
        />
      </Section>
      <Section title="Unique users" caption="Distinct people across all servers">
        <AreaChart
          title="Unique users"
          caption="Distinct people across all servers, one snapshot a day"
          height={200}
          data={days.map((d, i) => ({
            label: axis[i]!,
            value: d.uniqueUsers,
            tip: `${dayTitle(d.day)}: ${number(d.uniqueUsers)} people`,
          }))}
        />
      </Section>
    </>
  );
}
