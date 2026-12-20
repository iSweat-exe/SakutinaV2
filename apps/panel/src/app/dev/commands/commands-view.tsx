"use client";

import { useMemo, useState } from "react";
import { dayTitle, number } from "@/lib/format";
import type { CommandUsage, DevCommands } from "@/lib/panel-db/developer/telemetry-schema";
import { dayAxis } from "@/v2/dev-format";
import { BarChart, EmptyState, Icon, KpiStrip, Section, Tag } from "@/v2";

/** Share of failed runs, in percent with one decimal. */
const failRate = (ok: number, failed: number) => (ok + failed === 0 ? 0 : Math.round((1000 * failed) / (ok + failed)) / 10);

/** What members run in 30 days: volume per day, the most used and failing commands, and the ones nobody runs. */
export function CommandsView({ data }: Readonly<{ data: DevCommands }>) {
  const [query, setQuery] = useState("");
  const axis = dayAxis(data.perDay.map((d) => d.day));
  const used = data.commands.filter((row) => row.ok + row.failed > 0);
  const dead = data.commands.filter((row) => row.ok + row.failed === 0);
  const broken = used.filter((row) => row.failed > 0).sort((a, b) => failRate(b.ok, b.failed) - failRate(a.ok, a.failed));
  const total = used.reduce((sum, row) => sum + row.ok + row.failed, 0);
  const failed = used.reduce((sum, row) => sum + row.failed, 0);
  const top = used.slice(0, 15);
  const peak = Math.max(1, ...top.map((row) => row.ok + row.failed));

  // Never-used commands grouped by their first word ("casino slots" under "casino"), filtered by the search box.
  const families = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const groups = new Map<string, string[]>();
    for (const row of dead) {
      if (needle && !row.command.toLowerCase().includes(needle)) continue;
      const family = row.command.split(" ")[0] ?? row.command;
      groups.set(family, [...(groups.get(family) ?? []), row.command]);
    }
    return [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [dead, query]);

  return (
    <>
      <KpiStrip
        items={[
          { label: "Runs, 30 days", value: number(total), context: "Across every server" },
          {
            label: "Failed",
            value: <span className={failed === 0 ? "dv-ok" : "dv-bad"}>{number(failed)}</span>,
            context: `${failRate(total - failed, failed)}% of runs`,
          },
          { label: "Never used", value: number(dead.length), context: "In 30 days" },
        ]}
      />
      <Section
        title="Per day"
        caption="Runs that succeeded and that failed"
        aside={
          <span className="dv-legend">
            <span>
              <i /> Succeeded
            </span>
            <span>
              <i className="b" /> 10% or more failed
            </span>
          </span>
        }
      >
        <BarChart
          title="Command runs per day"
          caption="Command runs per day, last 30 days, UTC. Days where 10% or more failed are marked."
          height={220}
          data={data.perDay.map((d, i) => ({
            label: axis[i]!,
            value: d.ok + d.failed,
            tip: `${dayTitle(d.day)}: ${number(d.ok)} succeeded, ${number(d.failed)} failed`,
            flag: d.ok + d.failed > 0 && d.failed / (d.ok + d.failed) >= 0.1,
          }))}
        />
      </Section>
      <div className="cols2">
        <section className="col colA" aria-label="Most used">
          <div className="sh">
            <div>
              <h2 className="t">Most used</h2>
              <p>Top 15, last 30 days</p>
            </div>
          </div>
          {top.length === 0 ? (
            <EmptyState icon="term" title="No run recorded yet" />
          ) : (
            <div className="dv-list">
              {top.map((row) => (
                <div className="dv-rank" key={row.command}>
                  <div>
                    <b>{row.command}</b>
                    <span className="mini" style={{ ["--w" as string]: `${((row.ok + row.failed) / peak) * 100}%` }}>
                      <i />
                    </span>
                  </div>
                  <span className="mn">{row.avgMs === null ? "" : `${number(row.avgMs)} ms`}</span>
                  <b className="n">{number(row.ok + row.failed)}</b>
                </div>
              ))}
            </div>
          )}
        </section>
        <section className="col colB" aria-label="Failing">
          <div className="sh">
            <div>
              <h2 className="t">Failing</h2>
              <p>Commands that threw, highest rate first</p>
            </div>
          </div>
          {broken.length === 0 ? (
            <EmptyState icon="term" title="No failing command" hint="Every run in the last 30 days succeeded." />
          ) : (
            <div className="dv-list">
              {broken.slice(0, 15).map((row: CommandUsage) => (
                <div className="dv-rank" key={row.command}>
                  <div>
                    <b>{row.command}</b>
                  </div>
                  <span className="mn">
                    {number(row.failed)} / {number(row.ok + row.failed)}
                  </span>
                  <Tag tone={failRate(row.ok, row.failed) >= 10 ? "bad" : "warn"}>{failRate(row.ok, row.failed)}%</Tag>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
      <Section
        title="Never used"
        caption="Registered commands without a single run in 30 days: dead, or nobody finds them"
        aside={
          <label className="dv-filter">
            <Icon name="search" />
            <input
              type="text"
              placeholder="Filter commands"
              aria-label="Filter commands"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
        }
      >
        {dead.length === 0 ? (
          <EmptyState icon="check" title="Every command was used" />
        ) : families.length === 0 ? (
          <EmptyState icon="search" title="No command matches" hint="Try another word." />
        ) : (
          <div className="dv-list">
            {families.map(([family, names]) => (
              <div className="dv-fam" key={family}>
                <b>
                  {family}
                  <small>{names.length}</small>
                </b>
                <div className="dv-chips">
                  {names.map((name) => (
                    <span className="dv-chip" key={name}>
                      {name}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </Section>
    </>
  );
}
