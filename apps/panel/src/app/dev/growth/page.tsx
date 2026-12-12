import type { Metadata } from "next";
import { TrendingUp } from "runeicons-react";
import { DayArea } from "@/components/dev/dev-charts";
import { DataUnavailable, DevPage } from "@/components/dev/dev-page";
import { Empty } from "@/components/kit/empty";
import { Section } from "@/components/kit/section";
import { StatTiles } from "@/components/kit/stat-tiles";
import { number, signed } from "@/lib/format";
import { getDevGrowth } from "@/lib/panel-db/developer/developer";

export const metadata: Metadata = { title: "Growth · Developer" };

async function GrowthData() {
  const days = await getDevGrowth().catch(() => null);

  if (!days) {
    return <DataUnavailable />;
  }

  if (days.length === 0) {
    return <Empty icon={TrendingUp} title="No snapshot yet" hint="The bot writes one a day, the first about a minute after it starts." />;
  }

  const first = days[0]!;
  const last = days.at(-1)!;

  return (
    <div className="flex flex-col gap-4">
      <StatTiles
        tiles={[
          {
            icon: TrendingUp,
            tint: "blue",
            label: "Servers",
            value: number(last.guilds),
            note: `${signed(last.guilds - first.guilds)} since ${first.day}`,
          },
          {
            icon: TrendingUp,
            tint: "teal",
            label: "Unique users",
            value: number(last.uniqueUsers),
            note: `${signed(last.uniqueUsers - first.uniqueUsers)} since ${first.day}`,
          },
          { icon: TrendingUp, tint: "violet", label: "Members", value: number(last.members), note: "counted per server" },
        ]}
      />
      <Section title="Servers" hint="One snapshot a day, because the database keeps no history of it">
        <DayArea
          rows={days.map((d) => ({ day: d.day, guilds: d.guilds }))}
          series={[{ key: "guilds", label: "Servers", color: "var(--chart-1)" }]}
        />
      </Section>
      <Section title="Unique users" hint="Distinct people across all servers">
        <DayArea
          rows={days.map((d) => ({ day: d.day, uniqueUsers: d.uniqueUsers }))}
          series={[{ key: "uniqueUsers", label: "Unique users", color: "var(--chart-2)" }]}
        />
      </Section>
    </div>
  );
}

export default function GrowthPage() {
  return (
    <DevPage title="Growth">
      <GrowthData />
    </DevPage>
  );
}
