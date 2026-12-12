import type { Metadata } from "next";
import { Server } from "runeicons-react";
import { DataUnavailable, DevPage } from "@/components/dev/dev-page";
import { Empty } from "@/components/kit/empty";
import { Section } from "@/components/kit/section";
import { StatTiles } from "@/components/kit/stat-tiles";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { guildIconUrl } from "@/lib/discord-guilds";
import { dayTitle, number } from "@/lib/format";
import { getDevGuilds } from "@/lib/panel-db/developer/developer";
import type { SizedGuild } from "@/lib/panel-db/developer/telemetry-schema";

export const metadata: Metadata = { title: "Servers · Developer" };

function GuildList({ guilds, empty }: Readonly<{ guilds: ReadonlyArray<SizedGuild>; empty: string }>) {
  if (guilds.length === 0) {
    return <Empty icon={Server} title={empty} />;
  }

  return (
    <ul className="divide-y">
      {guilds.map((guild) => {
        const name = guild.name ?? `Server ${guild.id}`;
        const icon = guildIconUrl({ id: guild.id, icon: guild.icon });

        return (
          <li key={guild.id} className="flex items-center gap-3 px-4 py-2.5">
            <Avatar className="size-8">
              {icon ? <AvatarImage src={icon} alt="" /> : null}
              <AvatarFallback>{name.slice(0, 2).toUpperCase()}</AvatarFallback>
            </Avatar>
            <span className="min-w-0 flex-1 truncate text-sm font-medium">{name}</span>
            <span className="text-xs text-muted-foreground tabular-nums">
              {guild.memberCount === null ? "—" : `${number(guild.memberCount)} members`}
            </span>
            <span className="w-32 text-right text-xs text-muted-foreground">
              {guild.lastActive ? `Active ${dayTitle(guild.lastActive)}` : "No activity recorded"}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

async function ServersData() {
  const guilds = await getDevGuilds().catch(() => null);

  if (!guilds) {
    return <DataUnavailable />;
  }

  return (
    <div className="flex flex-col gap-4">
      <StatTiles
        tiles={[
          {
            icon: Server,
            tint: "teal",
            label: "Small",
            value: number(guilds.small.guilds),
            note: `Under 100 members · ${number(guilds.small.members)} in total`,
          },
          {
            icon: Server,
            tint: "blue",
            label: "Medium",
            value: number(guilds.medium.guilds),
            note: `100 to 999 · ${number(guilds.medium.members)} in total`,
          },
          {
            icon: Server,
            tint: "violet",
            label: "Large",
            value: number(guilds.large.guilds),
            note: `1,000 or more · ${number(guilds.large.members)} in total`,
          },
        ]}
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Largest" hint="By member count" flush>
          <GuildList guilds={guilds.largest} empty="No server yet" />
        </Section>
        <Section title="Inactive" hint={`${number(guilds.inactiveCount)} with no activity for 14 days or more, longest first`} flush>
          <GuildList guilds={guilds.inactive} empty="Every server was active recently" />
        </Section>
      </div>
    </div>
  );
}

export default function ServersPage() {
  return (
    <DevPage title="Servers">
      <ServersData />
    </DevPage>
  );
}
