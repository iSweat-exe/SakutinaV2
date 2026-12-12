import type { Metadata } from "next";
import { CircleCheck } from "runeicons-react";
import { DataUnavailable, DevPage, utc } from "@/components/dev/dev-page";
import { DayBars } from "@/components/dev/dev-charts";
import { Empty } from "@/components/kit/empty";
import { Section } from "@/components/kit/section";
import { StatTiles } from "@/components/kit/stat-tiles";
import { number } from "@/lib/format";
import { getDevErrors } from "@/lib/panel-db/developer/developer";

export const metadata: Metadata = { title: "Errors · Developer" };

const SOURCE: Record<string, string> = { command: "Command", component: "Button or menu", event: "Event", job: "Background job" };

async function ErrorsData() {
  const errors = await getDevErrors().catch(() => null);

  if (!errors) {
    return <DataUnavailable />;
  }

  return (
    <div className="flex flex-col gap-4">
      <StatTiles
        tiles={[
          { icon: CircleCheck, tint: errors.total24h === 0 ? "green" : "rose", label: "Last 24 hours", value: number(errors.total24h) },
          { icon: CircleCheck, tint: "amber", label: "Last 7 days", value: number(errors.total7d) },
        ]}
      />
      <Section title="Per day" hint="Last 14 days, UTC">
        <DayBars rows={errors.perDay} series={[{ key: "count", label: "Errors", color: "var(--chart-1)" }]} height={160} />
      </Section>
      <Section title="Most frequent" hint="Same source, name and message, over 7 days" flush>
        {errors.groups.length === 0 ? (
          <Empty icon={CircleCheck} tint="green" title="No error in the last 7 days" />
        ) : (
          <ul className="divide-y">
            {errors.groups.map((group) => (
              <li key={`${group.source}|${group.name}|${group.message}`} className="flex items-start gap-3 px-4 py-2.5 text-sm">
                <span className="w-10 shrink-0 text-right font-display font-semibold tabular-nums">{number(group.count)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{group.name}</span>
                  <span className="block break-words text-xs text-muted-foreground">{group.message || "No message"}</span>
                </span>
                <span className="shrink-0 text-right text-xs text-muted-foreground">
                  {SOURCE[group.source]}
                  <br />
                  {utc(group.lastAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>
      <Section title="Latest" hint="The 20 most recent, with the server they happened on" flush>
        {errors.recent.length === 0 ? (
          <Empty icon={CircleCheck} tint="green" title="Nothing recorded yet" />
        ) : (
          <ul className="divide-y">
            {errors.recent.map((row, index) => (
              <li key={`${row.occurredAt}-${index}`} className="flex items-start gap-3 px-4 py-2 text-xs">
                <span className="w-36 shrink-0 text-muted-foreground tabular-nums">{utc(row.occurredAt)}</span>
                <span className="min-w-0 flex-1 break-words">
                  <span className="font-medium">{row.name}</span> · {row.message || "No message"}
                </span>
                <span className="shrink-0 text-muted-foreground">{row.guildId ? `Server ${row.guildId}` : "—"}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}

export default function ErrorsPage() {
  return (
    <DevPage title="Errors">
      <ErrorsData />
    </DevPage>
  );
}
