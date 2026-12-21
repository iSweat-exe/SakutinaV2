import { Suspense, type ReactNode } from "react";
import { guildIconUrl } from "@/lib/discord-guilds";
import { guildIdOrNotFound } from "@/lib/guild-id";
import { getDeveloperAccess } from "@/lib/panel-db/developer/developer";
import { getMyGuilds } from "@/lib/panel-db/guilds/guilds";
import type { PanelGuild } from "@/lib/panel-db/guilds/guilds-schema";
import { getPermissions } from "@/lib/panel-db/permissions/permissions";
import { getPanelUser } from "@/lib/user";
import { V2Root, type ServerChoice } from "@/v2";
import { BotVersion } from "@/v2/bot-version";
import { buildClientNav } from "@/v2/client-nav";
import { GuildShell } from "./guild-shell";

const nameOf = (guild: PanelGuild) => guild.name ?? `Server ${guild.id}`;

/** Loads who is signed in, their servers and their permissions, then wraps the page in the V2 shell. Reads cookies: inside <Suspense>. */
export async function GuildFrame({ params, children }: Readonly<{ params: Promise<{ guildId: string }>; children: ReactNode }>) {
  const guildId = guildIdOrNotFound((await params).guildId);
  const [guilds, permissions, user, developer] = await Promise.all([
    getMyGuilds().catch(() => null),
    getPermissions(guildId).catch(() => null),
    getPanelUser(),
    getDeveloperAccess().catch(() => ({ state: "denied" as const })),
  ]);

  const servers: ServerChoice[] = (guilds ?? []).map((guild) => ({
    id: guild.id,
    name: nameOf(guild),
    subtitle: guild.memberCount === null ? "Server" : `${guild.memberCount.toLocaleString("en-GB")} members`,
    initials: nameOf(guild).slice(0, 2).toUpperCase(),
    iconUrl: guildIconUrl(guild) ?? undefined,
    href: `/servers/${guild.id}/dashboard`,
  }));

  return (
    <V2Root>
      <GuildShell
        nav={buildClientNav(guildId, permissions?.levels ?? null, developer.state === "granted")}
        servers={servers}
        currentServerId={guildId}
        version={
          <Suspense fallback={<small className="ver">{"\u00a0"}</small>}>
            <BotVersion />
          </Suspense>
        }
        user={user ? { name: user.name, role: user.handle, avatarUrl: user.avatarUrl ?? undefined } : undefined}
      >
        {children}
      </GuildShell>
    </V2Root>
  );
}
