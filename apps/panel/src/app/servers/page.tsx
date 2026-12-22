import type { Metadata } from "next";
import { Suspense } from "react";
import { Banner, EmptyState, Icon, Skeleton, V2Root } from "@/v2";
import { guildIconUrl } from "@/lib/discord-guilds";
import { getMyGuilds } from "@/lib/panel-db/guilds/guilds";
import { ServerCards, type ServerCard } from "./server-cards";

export const metadata: Metadata = { title: "Servers" };

export default function ServersPage() {
  return (
    <V2Root>
      <div className="sv">
        <header className="svbrand">
          <span className="mark">
            <Icon name="sparkle" />
          </span>
          Sakutina
        </header>
        <main>
          <h1 className="tt">
            <Icon name="grid" />
            <span>Your servers</span>
          </h1>
          <p className="svsub">Pick the server you want to manage.</p>
          <Suspense
            fallback={
              <div className="svwait">
                <Skeleton height={232} />
                <Skeleton height={232} />
              </div>
            }
          >
            <ServerList />
          </Suspense>
        </main>
      </div>
    </V2Root>
  );
}

/** The servers the signed-in person manages and the bot is on. Reads cookies: render it inside <Suspense>. */
async function ServerList() {
  const guilds = await getMyGuilds().catch(() => null);

  if (guilds === null) {
    return (
      <div className="svmsg">
        <Banner tone="bad" title="Database unavailable">
          The servers could not be loaded. Try again in a moment.
        </Banner>
      </div>
    );
  }

  if (guilds.length === 0) {
    return (
      <div className="svmsg">
        <EmptyState icon="grid" title="No server" hint="You manage no server the bot is on." />
      </div>
    );
  }

  const servers: ServerCard[] = guilds.map((guild) => ({
    id: guild.id,
    name: guild.name ?? `Server ${guild.id}`,
    meta: `${guild.role === "owner" ? "Owner" : "Admin"} · ${
      guild.memberCount === null ? "The bot is not on this server yet" : `${guild.memberCount.toLocaleString("en-GB")} members`
    }`,
    iconUrl: guildIconUrl(guild),
  }));

  return <ServerCards servers={servers} />;
}
