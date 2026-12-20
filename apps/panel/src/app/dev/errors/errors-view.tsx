import { number, dayTitle } from "@/lib/format";
import type { DevErrors, ErrorSource } from "@/lib/panel-db/developer/telemetry-schema";
import { BarChart, EmptyState, ExpandableRow, KpiStrip, Section } from "@/v2";
import { dayAxis, utc } from "@/v2/dev-format";

const SOURCE: Record<ErrorSource, string> = { command: "Command", component: "Button or menu", event: "Event", job: "Background job" };

/** The error totals, a 14-day chart, the most frequent errors and the latest ones; every row opens to read the full message. */
export function ErrorsView({ errors }: Readonly<{ errors: DevErrors }>) {
  const axis = dayAxis(errors.perDay.map((d) => d.day));

  return (
    <>
      <KpiStrip
        items={[
          {
            label: "Last 24 hours",
            value: <span className={errors.total24h === 0 ? "dv-ok" : undefined}>{number(errors.total24h)}</span>,
            context: errors.total24h === 0 ? "No errors today" : "Since yesterday",
          },
          {
            label: "Last 7 days",
            value: number(errors.total7d),
            context: errors.total7d === 1 ? "One distinct error" : "Counted once per repeat",
          },
        ]}
      />
      <Section title="Per day" caption="Last 14 days, UTC">
        <BarChart
          title="Errors per day"
          caption="Errors per day, last 14 days, UTC"
          height={220}
          data={errors.perDay.map((d, i) => ({
            label: axis[i]!,
            value: d.count,
            tip: `${dayTitle(d.day)}: ${number(d.count)} ${d.count === 1 ? "error" : "errors"}`,
            flag: d.count > 0,
          }))}
        />
      </Section>
      <Section title="Most frequent" caption="Same source, name and message, over 7 days. Select a row to read it whole.">
        {errors.groups.length === 0 ? (
          <EmptyState icon="check" title="No error in the last 7 days" />
        ) : (
          <div className="dv-list">
            {errors.groups.map((group, index) => (
              <ExpandableRow
                key={`${group.source}|${group.name}|${group.message}`}
                rank={`${index + 1}`}
                tag={group.name}
                summary={group.message || "No message"}
                meta={
                  <>
                    <span>{number(group.count)}×</span>
                    <br />
                    <span>{utc(group.lastAt)}</span>
                  </>
                }
              >
                <span>
                  <b>Source</b> {SOURCE[group.source]}
                </span>
                <span>
                  <b>Servers</b> {number(group.guilds)}
                </span>
                <span>
                  <b>Seen</b> {number(group.count)} times, last {utc(group.lastAt)}
                </span>
                <span>
                  <b>Message</b> {group.message || "No message"}
                </span>
              </ExpandableRow>
            ))}
          </div>
        )}
      </Section>
      <Section title="Latest" caption="The 20 most recent, with the server they happened on">
        {errors.recent.length === 0 ? (
          <EmptyState icon="check" title="Nothing recorded yet" />
        ) : (
          <div className="dv-list">
            {errors.recent.map((row, index) => (
              <ExpandableRow
                key={`${row.occurredAt}-${index}`}
                rank={`${index + 1}`}
                tag={row.name}
                summary={row.message || "No message"}
                meta={
                  <>
                    <span>{utc(row.occurredAt)}</span>
                    <br />
                    <span>{row.guildId ? `Server ${row.guildId}` : "No server"}</span>
                  </>
                }
              >
                <span>
                  <b>Source</b> {SOURCE[row.source]}
                </span>
                <span>
                  <b>Server</b> {row.guildId ?? "—"}
                </span>
                <span>
                  <b>Seen</b> {utc(row.occurredAt)}
                </span>
                <span>
                  <b>Message</b> {row.message || "No message"}
                </span>
              </ExpandableRow>
            ))}
          </div>
        )}
      </Section>
    </>
  );
}
