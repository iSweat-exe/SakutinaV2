import type { Metadata } from "next";
import { Terminal } from "runeicons-react";
import { DayBars } from "@/components/dev/dev-charts";
import { DataUnavailable, DevPage } from "@/components/dev/dev-page";
import { Empty } from "@/components/kit/empty";
import { Section } from "@/components/kit/section";
import { Status } from "@/components/kit/status";
import { StatTiles } from "@/components/kit/stat-tiles";
import { number } from "@/lib/format";
import { getDevCommands } from "@/lib/panel-db/developer/developer";

export const metadata: Metadata = { title: "Commands · Developer" };

/** Share of failed runs, in percent with one decimal. */
const failRate = (ok: number, failed: number) => (ok + failed === 0 ? 0 : Math.round((1000 * failed) / (ok + failed)) / 10);

async function CommandsData() {
  const data = await getDevCommands().catch(() => null);

  if (!data) {
    return <DataUnavailable />;
  }

  const used = data.commands.filter((row) => row.ok + row.failed > 0);
  const dead = data.commands.filter((row) => row.ok + row.failed === 0);
  const broken = used.filter((row) => row.failed > 0).sort((a, b) => failRate(b.ok, b.failed) - failRate(a.ok, a.failed));
  const total = used.reduce((sum, row) => sum + row.ok + row.failed, 0);
  const failed = used.reduce((sum, row) => sum + row.failed, 0);

  return (
    <div className="flex flex-col gap-4">
      <StatTiles
        tiles={[
          { icon: Terminal, tint: "blue", label: "Runs, 30 days", value: number(total) },
          {
            icon: Terminal,
            tint: failed === 0 ? "green" : "rose",
            label: "Failed",
            value: number(failed),
            note: `${failRate(total - failed, failed)}%`,
          },
          {
            icon: Terminal,
            tint: dead.length === 0 ? "green" : "amber",
            label: "Never used",
            value: number(dead.length),
            note: "in 30 days",
          },
        ]}
      />
      <Section title="Per day" hint="Runs that succeeded and that failed">
        <DayBars
          rows={data.perDay}
          series={[
            { key: "ok", label: "Succeeded", color: "var(--chart-2)" },
            { key: "failed", label: "Failed", color: "var(--chart-1)" },
          ]}
          height={180}
        />
      </Section>
      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Most used" hint="Top 15, last 30 days" flush>
          {used.length === 0 ? (
            <Empty icon={Terminal} title="No run recorded yet" />
          ) : (
            <ul className="divide-y">
              {used.slice(0, 15).map((row) => (
                <li key={row.command} className="flex items-center gap-3 px-4 py-2 text-sm">
                  <span className="min-w-0 flex-1 truncate font-medium">{row.command}</span>
                  <span className="text-xs text-muted-foreground tabular-nums">{row.avgMs === null ? "" : `${number(row.avgMs)} ms`}</span>
                  <span className="w-14 text-right font-display font-semibold tabular-nums">{number(row.ok + row.failed)}</span>
                </li>
              ))}
            </ul>
          )}
        </Section>
        <Section title="Failing" hint="Commands that threw, highest rate first" flush>
          {broken.length === 0 ? (
            <Empty icon={Terminal} tint="green" title="No failing command" />
          ) : (
            <ul className="divide-y">
              {broken.slice(0, 15).map((row) => (
                <li key={row.command} className="flex items-center gap-3 px-4 py-2 text-sm">
                  <span className="min-w-0 flex-1 truncate font-medium">{row.command}</span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {number(row.failed)} / {number(row.ok + row.failed)}
                  </span>
                  <Status tint={failRate(row.ok, row.failed) >= 10 ? "rose" : "amber"}>{failRate(row.ok, row.failed)}%</Status>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
      <Section title="Never used" hint="Registered commands without a single run in 30 days: dead, or nobody finds them" flush>
        {dead.length === 0 ? (
          <Empty icon={Terminal} tint="green" title="Every command was used" />
        ) : (
          <p className="px-4 py-3 text-sm leading-relaxed text-muted-foreground">{dead.map((row) => row.command).join(" · ")}</p>
        )}
      </Section>
    </div>
  );
}

export default function CommandsPage() {
  return (
    <DevPage title="Commands">
      <CommandsData />
    </DevPage>
  );
}
