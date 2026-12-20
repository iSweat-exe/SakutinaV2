"use client";

import { dayTitle, number } from "@/lib/format";
import { guildIconUrl } from "@/lib/discord-guilds";
import type { DevGuilds, SizedGuild } from "@/lib/panel-db/developer/telemetry-schema";
import { DataTable, KpiStrip, type Column } from "@/v2";

function Name({ guild }: Readonly<{ guild: SizedGuild }>) {
  const name = guild.name ?? `Server ${guild.id}`;
  const icon = guildIconUrl({ id: guild.id, icon: guild.icon });

  return (
    <span className="dv-who">
      <span className="av">
        {/* eslint-disable-next-line @next/next/no-img-element -- a Discord CDN picture of unknown size */}
        {icon ? <img src={icon} alt="" /> : name.slice(0, 2).toUpperCase()}
      </span>
      <b>{name}</b>
    </span>
  );
}

const lastActive = (guild: SizedGuild) => (guild.lastActive ? `Active ${dayTitle(guild.lastActive)}` : "No activity recorded");

/** The bot's servers by size, the largest ones and those that went quiet. */
export function ServersView({ data }: Readonly<{ data: DevGuilds }>) {
  const largest: Column<SizedGuild>[] = [
    { key: "name", label: "Server", width: "minmax(0,1fr)", role: "title", cell: (guild) => <Name guild={guild} /> },
    {
      key: "members",
      label: "Members",
      width: "110px",
      numeric: true,
      cell: (guild) => (guild.memberCount === null ? "—" : number(guild.memberCount)),
    },
    { key: "active", label: "Activity", width: "190px", cell: (guild) => <small>{lastActive(guild)}</small> },
  ];
  const inactive: Column<SizedGuild>[] = [
    { key: "name", label: "Server", width: "minmax(0,1fr)", role: "title", cell: (guild) => <Name guild={guild} /> },
    { key: "active", label: "Activity", width: "180px", cell: (guild) => <small className="dv-r">{lastActive(guild)}</small> },
  ];

  return (
    <>
      <KpiStrip
        items={[
          { label: "Small", value: number(data.small.guilds), context: `Under 100 members · ${number(data.small.members)} in total` },
          { label: "Medium", value: number(data.medium.guilds), context: `100 to 999 · ${number(data.medium.members)} in total` },
          { label: "Large", value: number(data.large.guilds), context: `1,000 or more · ${number(data.large.members)} in total` },
        ]}
      />
      <div className="cols2">
        <section className="col colA" aria-label="Largest">
          <div className="sh">
            <div>
              <h2 className="t">Largest</h2>
              <p>By member count</p>
            </div>
          </div>
          <DataTable
            label="Largest servers"
            columns={largest}
            rows={data.largest}
            rowKey={(guild) => guild.id}
            empty={{ icon: "box", title: "No server yet" }}
          />
        </section>
        <section className="col colB" aria-label="Inactive">
          <div className="sh">
            <div>
              <h2 className="t">Inactive</h2>
              <p>{number(data.inactiveCount)} with no activity for 14 days or more, longest first</p>
            </div>
          </div>
          <DataTable
            label="Inactive servers"
            columns={inactive}
            rows={data.inactive}
            rowKey={(guild) => guild.id}
            empty={{ icon: "box", title: "Every server was active recently" }}
          />
        </section>
      </div>
    </>
  );
}
